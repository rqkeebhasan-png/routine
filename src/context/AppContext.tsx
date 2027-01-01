import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { INITIAL_TOPICS, SUBJECTS } from '../data/studyPlan';
import { computeTimerSnapshot, getBlockElapsedFocusSeconds } from '../engine/timerEngine';
import { dataAdapter } from '../services/storage';
import {
  getCurrentCloudUser,
  pushDailyRule,
  pushExamOffset,
  pushRecallNote,
  pushSession,
  pushSettings,
  pushTopicProgress,
  removeRecallNote,
  removeSession,
  removeTopicRow,
  signInWithEmail,
  signOutCloudUser,
  signUpWithEmail,
  syncFullState,
  type CloudUser,
} from '../services/storage/appwriteSync';
import type {
  ActiveTimerSnapshot,
  AppSettings,
  BackupPayload,
  DailyRuleCheckMap,
  ExamOffsetMap,
  RecallNote,
  StudyRule,
  StudySessionRecord,
  SubjectCode,
  TopicItem,
  TopicProgressMap,
  ViewRoute,
} from '../types';
import { playChime, showBrowserNotification } from '../utils/audio';
import { formatHMS, formatMS } from '../utils/format';

const VALID_ROUTES: ViewRoute[] = ['timer', 'schedule', 'exams', 'recall', 'analytics', 'settings'];

function parseHashRoute(): ViewRoute {
  const hash = window.location.hash.replace(/^#\/?/, '').split('?')[0].toLowerCase();
  if (VALID_ROUTES.includes(hash as ViewRoute)) {
    return hash as ViewRoute;
  }
  return 'timer';
}

interface AppContextValue {
  route: ViewRoute;
  navigate: (route: ViewRoute) => void;
  zenMode: boolean;
  setZenMode: (value: boolean) => void;

  // Settings
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => void;

  // Clock & Preview Simulator
  snapshot: ActiveTimerSnapshot;
  isPreviewMode: boolean;
  previewEpochOffsetMs: number | null;
  setPreviewDateTime: (epochMs: number) => void;
  exitPreviewMode: () => void;

  // Sessions & Check-In Tracking
  sessions: StudySessionRecord[];
  activeSession: StudySessionRecord | null;
  checkInCurrentBlock: () => void;
  pauseActiveSession: (reason?: string) => void;
  resumeActiveSession: () => void;
  completeActiveSession: () => void;
  addManualSession: (entry: {
    dateKey: string;
    subject: SubjectCode;
    minutes: number;
    blockId: StudySessionRecord['blockId'];
  }) => void;
  deleteSession: (id: string) => void;

  // Topics
  allTopics: TopicItem[];
  topicProgress: TopicProgressMap;
  toggleTopic: (topicId: string) => void;
  addCustomTopic: (subject: SubjectCode, title: string, targetDateLabel?: string) => void;
  deleteCustomTopic: (topicId: string) => void;

  // Recall Notes
  recallNotes: RecallNote[];
  addRecallNote: (input: {
    subject: SubjectCode;
    kind: RecallNote['kind'];
    prompt: string;
    answer: string;
  }) => void;
  toggleRecallMastered: (id: string) => void;
  deleteRecallNote: (id: string) => void;

  // Daily Rules
  dailyRules: DailyRuleCheckMap;
  toggleDailyRule: (dateKey: string, ruleId: StudyRule['id']) => void;

  // Exam Day Recovery Offsets
  examOffsets: ExamOffsetMap;
  setExamDayOffset: (dateKey: string, startMinutes: number, durationMinutes: number) => void;

  // Backup / Reset
  exportData: () => BackupPayload;
  importData: (payload: BackupPayload) => void;
  resetAllData: () => void;

  // Appwrite Cloud Sync & Auth
  cloudUser: CloudUser | null;
  cloudSyncState: 'local' | 'syncing' | 'synced' | 'error';
  cloudLastSyncedAt: string | null;
  cloudError: string | null;
  authModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  syncNow: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [route, setRoute] = useState<ViewRoute>(() => parseHashRoute());
  const [zenMode, setZenMode] = useState(false);

  const [settings, setSettings] = useState<AppSettings>(() => dataAdapter.getSettings());
  const [sessions, setSessions] = useState<StudySessionRecord[]>(() => dataAdapter.getSessions());
  const [topicProgress, setTopicProgress] = useState<TopicProgressMap>(() =>
    dataAdapter.getTopicProgress()
  );
  const [customTopics, setCustomTopics] = useState<TopicItem[]>(() =>
    dataAdapter.getCustomTopics()
  );
  const [recallNotes, setRecallNotes] = useState<RecallNote[]>(() => dataAdapter.getRecallNotes());
  const [dailyRules, setDailyRules] = useState<DailyRuleCheckMap>(() =>
    dataAdapter.getDailyRules()
  );
  const [examOffsets, setExamOffsets] = useState<ExamOffsetMap>(() => dataAdapter.getExamOffsets());

  // Cloud Sync & Auth State
  const [cloudUser, setCloudUser] = useState<CloudUser | null>(null);
  const [cloudSyncState, setCloudSyncState] = useState<'local' | 'syncing' | 'synced' | 'error'>(
    'local'
  );
  const [cloudLastSyncedAt, setCloudLastSyncedAt] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const cloudUserRef = useRef<CloudUser | null>(null);
  cloudUserRef.current = cloudUser;

  // Preview time offset (ms relative to real Date.now() when active)
  const [previewBase, setPreviewBase] = useState<{ startRealMs: number; startSimMs: number } | null>(
    null
  );
  const [realNowMs, setRealNowMs] = useState<number>(() => Date.now());

  // 1-second aligned wall-clock tick
  useEffect(() => {
    let timeoutId: number;
    const scheduleTick = () => {
      const now = Date.now();
      const delay = 1000 - (now % 1000) + 15;
      timeoutId = window.setTimeout(() => {
        setRealNowMs(Date.now());
        scheduleTick();
      }, delay);
    };
    scheduleTick();
    return () => window.clearTimeout(timeoutId);
  }, []);

  // Hash router listener
  useEffect(() => {
    const onHashChange = () => setRoute(parseHashRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((nextRoute: ViewRoute) => {
    setRoute(nextRoute);
    const targetHash = nextRoute === 'timer' ? '#/' : `#/${nextRoute}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  }, []);

  // Apply theme & lang classes on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.lang = settings.language;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', settings.theme === 'dark' ? '#0C0E12' : '#F4F2EC');
    }
  }, [settings.theme, settings.language]);

  const effectiveNowMs = useMemo(() => {
    if (!previewBase) return realNowMs;
    return previewBase.startSimMs + (realNowMs - previewBase.startRealMs);
  }, [previewBase, realNowMs]);

  const snapshot = useMemo(
    () =>
      computeTimerSnapshot(effectiveNowMs, {
        timezoneLock: settings.timezoneLock,
        examOffsets,
        defaultRecoveryStartMinutes: settings.examRecoveryStartMinutes,
        defaultRecoveryDurationMinutes: settings.examRecoveryDurationMinutes,
      }),
    [
      effectiveNowMs,
      settings.timezoneLock,
      settings.examRecoveryStartMinutes,
      settings.examRecoveryDurationMinutes,
      examOffsets,
    ]
  );

  // Dynamic browser tab title
  useEffect(() => {
    const isBn = settings.language === 'bn';
    if (snapshot.status === 'focus' || snapshot.status === 'recall') {
      const subj = snapshot.currentSegmentSubject ?? 'RECALL';
      const label = isBn ? SUBJECTS[subj].shortBn : SUBJECTS[subj].shortEn;
      document.title = `${formatMS(snapshot.cycleRemainingSeconds, settings.numerals)} · ${label} — Fixed Timer`;
    } else if (snapshot.status === 'break') {
      document.title = `${formatMS(snapshot.cycleRemainingSeconds, settings.numerals)} · ${isBn ? 'বিরতি' : 'Break'} — Fixed Timer`;
    } else if (snapshot.status === 'exam') {
      document.title = `${formatHMS(snapshot.blockRemainingSeconds, settings.numerals)} · ${isBn ? 'পরীক্ষা' : 'Exam'} — Fixed Timer`;
    } else if (snapshot.nextBlock && snapshot.status === 'gap') {
      document.title = `${formatHMS(snapshot.secondsUntilNextBlock, settings.numerals)} → ${isBn ? 'পরবর্তী ব্লক' : 'Next'} — Fixed Timer`;
    } else {
      document.title = isBn ? 'PSTU CSE রুটিন — ফিক্সড টাইমার' : 'PSTU CSE Routine — Fixed Timer';
    }
  }, [snapshot, settings.language, settings.numerals]);

  // Chime & notification on state transitions (LIVE clock only)
  const prevTransitionRef = useRef<{ status: string; cycleKey: string } | null>(null);
  useEffect(() => {
    if (previewBase) {
      prevTransitionRef.current = null;
      return;
    }
    const cycleKey = `${snapshot.dateKey}_${snapshot.currentBlock?.id ?? 'none'}_${snapshot.currentCycle?.kind ?? 'none'}_${snapshot.currentCycle?.index ?? 0}`;
    const prev = prevTransitionRef.current;
    prevTransitionRef.current = { status: snapshot.status, cycleKey };

    if (!prev || (prev.status === snapshot.status && prev.cycleKey === cycleKey)) {
      return;
    }

    if (settings.soundEnabled) {
      playChime(settings.chimeStyle, settings.soundVolume);
    }

    if (settings.notificationsEnabled) {
      const isBn = settings.language === 'bn';
      if (snapshot.status === 'focus' && snapshot.currentSegmentSubject) {
        const name = isBn
          ? SUBJECTS[snapshot.currentSegmentSubject].nameBn
          : SUBJECTS[snapshot.currentSegmentSubject].nameEn;
        showBrowserNotification(
          isBn ? 'ফোকাস ব্লক শুরু হয়েছে' : 'Focus Block Started',
          isBn ? `${name} — ফোন দূরে রাখো, ৫০ মিনিট মন দাও।` : `${name} — Keep phone away, 50m focus.`
        );
      } else if (snapshot.status === 'break') {
        showBrowserNotification(
          isBn ? '১০ মিনিট বিরতি' : '10-Minute Break',
          isBn ? 'চোখ বিশ্রাম দাও, পানি খাও।' : 'Stretch, hydrate, rest your eyes.'
        );
      } else if (snapshot.status === 'recall') {
        showBrowserNotification(
          isBn ? 'রিভিশন সময় (৯:৩০–১০:০০)' : 'Active Recall Time (9:30–10:00 PM)',
          isBn ? 'না দেখে সূত্র ও ভুলগুলো মনে করো।' : 'Recall formulas & mistakes without looking.'
        );
      } else if (snapshot.status === 'sleep') {
        showBrowserNotification(
          isBn ? 'ঘুমের সময় (১১:০০)' : 'Sleep Time (11:00 PM)',
          isBn ? 'অন্তত ৭ ঘণ্টা ঘুমাও।' : 'Target at least 7 hours of sleep.'
        );
      }
    }
  }, [snapshot, previewBase, settings]);

  // Screen Wake Lock while in Zen mode or actively checked in
  const activeSession = useMemo(() => {
    if (!snapshot.currentBlock) return null;
    return (
      sessions.find(
        (s) =>
          s.dateKey === snapshot.dateKey &&
          s.blockId === snapshot.currentBlock?.id &&
          s.status !== 'completed'
      ) ?? null
    );
  }, [sessions, snapshot.dateKey, snapshot.currentBlock]);

  useEffect(() => {
    if (!settings.wakeLockEnabled && !zenMode) return;
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;
    const shouldLock = zenMode || activeSession?.status === 'active';
    if (!shouldLock) return;

    (navigator as Navigator & { wakeLock: { request: (t: 'screen') => Promise<WakeLockSentinel> } }).wakeLock
      .request('screen')
      .then((s) => {
        if (cancelled) {
          s.release().catch(() => {});
        } else {
          sentinel = s;
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      sentinel?.release().catch(() => {});
    };
  }, [settings.wakeLockEnabled, zenMode, activeSession?.status]);

  // Track real elapsed seconds for an active checked-in session (LIVE mode only)
  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;
  const activeSessionRef = useRef(activeSession);
  activeSessionRef.current = activeSession;
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  useEffect(() => {
    if (previewBase) return;
    const id = window.setInterval(() => {
      const current = activeSessionRef.current;
      const snap = snapshotRef.current;
      if (!current) return;

      // Auto-complete session if wall clock moved past the block
      if (!snap.currentBlock || snap.currentBlock.id !== current.blockId || snap.dateKey !== current.dateKey) {
        const updated: StudySessionRecord = {
          ...current,
          status: 'completed',
          completed: true,
          lastUpdatedAt: new Date().toISOString(),
        };
        const nextList = sessionsRef.current.map((s) => (s.id === current.id ? updated : s));
        setSessions(nextList);
        dataAdapter.saveSessions(nextList);
        return;
      }

      if (snap.status === 'break') return; // Breaks are expected rest, don't penalize

      const updated: StudySessionRecord = {
        ...current,
        focusedSeconds:
          current.status === 'active' ? current.focusedSeconds + 1 : current.focusedSeconds,
        missedSeconds:
          current.status === 'paused' ? current.missedSeconds + 1 : current.missedSeconds,
        subject: snap.currentSegmentSubject ?? current.subject,
        cyclesCompleted: Math.floor(
          (current.status === 'active' ? current.focusedSeconds + 1 : current.focusedSeconds) /
            3000
        ),
        lastUpdatedAt: new Date().toISOString(),
      };
      const nextList = sessionsRef.current.map((s) => (s.id === current.id ? updated : s));
      setSessions(nextList);
      // Persist every 10 seconds to reduce localStorage thrashing
      if ((updated.focusedSeconds + updated.missedSeconds) % 10 === 0) {
        dataAdapter.saveSessions(nextList);
      }
      // Mirror to Appwrite every 30 seconds when signed in
      if (
        cloudUserRef.current &&
        (updated.focusedSeconds + updated.missedSeconds) % 30 === 0
      ) {
        pushSession(cloudUserRef.current.id, updated).catch(() => {});
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [previewBase]);

  const runFullSync = useCallback(async (user: CloudUser) => {
    setCloudSyncState('syncing');
    setCloudError(null);
    try {
      const localBackup = dataAdapter.exportBackup();
      const mapById: Record<string, TopicItem> = {};
      for (const t of [...INITIAL_TOPICS, ...localBackup.customTopics]) {
        mapById[t.id] = t;
      }
      const merged = await syncFullState(user.id, localBackup, mapById);
      dataAdapter.saveSettings(merged.settings);
      dataAdapter.saveSessions(merged.sessions);
      dataAdapter.saveTopicProgress(merged.topicProgress);
      dataAdapter.saveCustomTopics(merged.customTopics);
      dataAdapter.saveRecallNotes(merged.recallNotes);
      dataAdapter.saveDailyRules(merged.dailyRules);
      dataAdapter.saveExamOffsets(merged.examOffsets);

      setSettings(merged.settings);
      setSessions(merged.sessions);
      setTopicProgress(merged.topicProgress);
      setCustomTopics(merged.customTopics);
      setRecallNotes(merged.recallNotes);
      setDailyRules(merged.dailyRules);
      setExamOffsets(merged.examOffsets);
      setCloudLastSyncedAt(merged.syncedAt);
      setCloudSyncState('synced');
    } catch (err) {
      setCloudSyncState('error');
      setCloudError(err instanceof Error ? err.message : 'Cloud sync failed');
    }
  }, []);

  // Restore existing Appwrite session silently (guarded by session hint to avoid guest 401 noise)
  useEffect(() => {
    let active = true;
    getCurrentCloudUser().then((user) => {
      if (!active || !user) return;
      setCloudUser(user);
      runFullSync(user);
    });
    return () => {
      active = false;
    };
  }, [runFullSync]);

  // Auto-sync when browser reconnects online
  useEffect(() => {
    const onOnline = () => {
      if (cloudUserRef.current) {
        runFullSync(cloudUserRef.current);
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [runFullSync]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const user = await signInWithEmail(email, password);
      setCloudUser(user);
      await runFullSync(user);
    },
    [runFullSync]
  );

  const signUp = useCallback(
    async (name: string, email: string, password: string) => {
      const user = await signUpWithEmail(name, email, password);
      setCloudUser(user);
      await runFullSync(user);
    },
    [runFullSync]
  );

  const signOut = useCallback(async () => {
    await signOutCloudUser();
    setCloudUser(null);
    setCloudSyncState('local');
    setCloudLastSyncedAt(null);
    setCloudError(null);
  }, []);

  const syncNow = useCallback(async () => {
    if (!cloudUserRef.current) return;
    await runFullSync(cloudUserRef.current);
  }, [runFullSync]);

  const openAuthModal = useCallback(() => setAuthModalOpen(true), []);
  const closeAuthModal = useCallback(() => setAuthModalOpen(false), []);

  // Actions
  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next: AppSettings = {
        ...prev,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      dataAdapter.saveSettings(next);
      if (cloudUserRef.current) {
        pushSettings(cloudUserRef.current.id, next).catch(() => {});
      }
      return next;
    });
  }, []);

  const checkInCurrentBlock = useCallback(() => {
    if (previewBase) return; // Don't write fake sessions while previewing time
    const block = snapshot.currentBlock;
    if (!block) return;
    if (snapshot.status === 'exam') return;

    const existing = sessions.find(
      (s) => s.dateKey === snapshot.dateKey && s.blockId === block.id
    );
    if (existing) {
      const updated: StudySessionRecord = {
        ...existing,
        status: 'active',
        completed: false,
        lastUpdatedAt: new Date().toISOString(),
      };
      const next = sessions.map((s) => (s.id === existing.id ? updated : s));
      setSessions(next);
      dataAdapter.saveSessions(next);
      if (cloudUserRef.current) {
        pushSession(cloudUserRef.current.id, updated).catch(() => {});
      }
      return;
    }

    // Calculate missed focus seconds (excluding scheduled 10m breaks) if checking in late
    const lateFocusSec = getBlockElapsedFocusSeconds(block, snapshot.secondsOfDay);
    const record: StudySessionRecord = {
      id: makeId('sess'),
      dateKey: snapshot.dateKey,
      blockId: block.id,
      subject: snapshot.currentSegmentSubject ?? block.primarySubject,
      plannedMinutes: block.totalFocusMinutes,
      focusedSeconds: 0,
      missedSeconds: Math.min(lateFocusSec, block.totalFocusMinutes * 60),
      cyclesCompleted: 0,
      checkedInAt: new Date().toISOString(),
      lastUpdatedAt: new Date().toISOString(),
      completed: false,
      status: 'active',
      syncStatus: 'local',
    };
    const next = [record, ...sessions];
    setSessions(next);
    dataAdapter.saveSessions(next);
    if (cloudUserRef.current) {
      pushSession(cloudUserRef.current.id, record).catch(() => {});
    }
  }, [previewBase, snapshot, sessions]);

  // Optional auto-check-in when a block begins
  useEffect(() => {
    if (!settings.autoCheckIn || previewBase) return;
    if (!snapshot.currentBlock || (snapshot.status !== 'focus' && snapshot.status !== 'recall')) return;
    const exists = sessions.some(
      (s) => s.dateKey === snapshot.dateKey && s.blockId === snapshot.currentBlock?.id
    );
    if (!exists) {
      checkInCurrentBlock();
    }
  }, [settings.autoCheckIn, previewBase, snapshot.currentBlock, snapshot.status, snapshot.dateKey, sessions, checkInCurrentBlock]);

  const pauseActiveSession = useCallback(
    (reason?: string) => {
      if (!activeSession) return;
      const updated: StudySessionRecord = {
        ...activeSession,
        status: 'paused',
        pauseReason: reason,
        lastUpdatedAt: new Date().toISOString(),
      };
      const next = sessions.map((s) => (s.id === activeSession.id ? updated : s));
      setSessions(next);
      dataAdapter.saveSessions(next);
      if (cloudUserRef.current) {
        pushSession(cloudUserRef.current.id, updated).catch(() => {});
      }
    },
    [activeSession, sessions]
  );

  const resumeActiveSession = useCallback(() => {
    if (!activeSession) return;
    const updated: StudySessionRecord = {
      ...activeSession,
      status: 'active',
      pauseReason: undefined,
      lastUpdatedAt: new Date().toISOString(),
    };
    const next = sessions.map((s) => (s.id === activeSession.id ? updated : s));
    setSessions(next);
    dataAdapter.saveSessions(next);
    if (cloudUserRef.current) {
      pushSession(cloudUserRef.current.id, updated).catch(() => {});
    }
  }, [activeSession, sessions]);

  const completeActiveSession = useCallback(() => {
    if (!activeSession) return;
    const updated: StudySessionRecord = {
      ...activeSession,
      status: 'completed',
      completed: true,
      lastUpdatedAt: new Date().toISOString(),
    };
    const next = sessions.map((s) => (s.id === activeSession.id ? updated : s));
    setSessions(next);
    dataAdapter.saveSessions(next);
    if (cloudUserRef.current) {
      pushSession(cloudUserRef.current.id, updated).catch(() => {});
    }
  }, [activeSession, sessions]);

  const addManualSession = useCallback(
    (entry: {
      dateKey: string;
      subject: SubjectCode;
      minutes: number;
      blockId: StudySessionRecord['blockId'];
    }) => {
      const nowIso = new Date().toISOString();
      const record: StudySessionRecord = {
        id: makeId('manual'),
        dateKey: entry.dateKey,
        blockId: entry.blockId,
        subject: entry.subject,
        plannedMinutes: entry.minutes,
        focusedSeconds: entry.minutes * 60,
        missedSeconds: 0,
        cyclesCompleted: Math.max(1, Math.floor(entry.minutes / 50)),
        checkedInAt: nowIso,
        lastUpdatedAt: nowIso,
        completed: true,
        status: 'completed',
        syncStatus: 'local',
      };
      const next = [record, ...sessions];
      setSessions(next);
      dataAdapter.saveSessions(next);
      if (cloudUserRef.current) {
        pushSession(cloudUserRef.current.id, record).catch(() => {});
      }
    },
    [sessions]
  );

  const deleteSession = useCallback(
    (id: string) => {
      const next = sessions.filter((s) => s.id !== id);
      setSessions(next);
      dataAdapter.saveSessions(next);
      if (cloudUserRef.current) {
        removeSession(cloudUserRef.current.id, id).catch(() => {});
      }
    },
    [sessions]
  );

  const allTopics = useMemo(
    () => [...INITIAL_TOPICS, ...customTopics].sort((a, b) => a.order - b.order),
    [customTopics]
  );

  const toggleTopic = useCallback(
    (topicId: string) => {
      setTopicProgress((prev) => {
        const current = prev[topicId]?.completed ?? false;
        const nowIso = new Date().toISOString();
        const entry = {
          completed: !current,
          completedAt: !current ? nowIso : undefined,
          updatedAt: nowIso,
        };
        const next: TopicProgressMap = {
          ...prev,
          [topicId]: entry,
        };
        dataAdapter.saveTopicProgress(next);
        if (cloudUserRef.current) {
          const found = [...INITIAL_TOPICS, ...customTopics].find((t) => t.id === topicId);
          pushTopicProgress(cloudUserRef.current.id, topicId, entry, {
            subject: found?.subject ?? 'CIT',
            title: found?.isCustom ? found.titleEn : undefined,
            groupLabel: found?.isCustom ? found.groupEn : undefined,
            isCustom: Boolean(found?.isCustom),
          }).catch(() => {});
        }
        return next;
      });
    },
    [customTopics]
  );

  const addCustomTopic = useCallback(
    (subject: SubjectCode, title: string, targetDateLabel?: string) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      const newTopic: TopicItem = {
        id: makeId('topic'),
        subject,
        groupEn: `${SUBJECTS[subject].shortEn} · Custom`,
        groupBn: `${SUBJECTS[subject].shortBn} · কাস্টম`,
        titleEn: trimmed,
        titleBn: trimmed,
        targetDateLabelEn: targetDateLabel || undefined,
        targetDateLabelBn: targetDateLabel || undefined,
        isCustom: true,
        order: 100 + customTopics.length,
      };
      const next = [...customTopics, newTopic];
      setCustomTopics(next);
      dataAdapter.saveCustomTopics(next);
      if (cloudUserRef.current) {
        pushTopicProgress(
          cloudUserRef.current.id,
          newTopic.id,
          { completed: false, updatedAt: new Date().toISOString() },
          { subject: newTopic.subject, title: newTopic.titleEn, groupLabel: newTopic.groupEn, isCustom: true }
        ).catch(() => {});
      }
    },
    [customTopics]
  );

  const deleteCustomTopic = useCallback(
    (topicId: string) => {
      const next = customTopics.filter((t) => t.id !== topicId);
      setCustomTopics(next);
      dataAdapter.saveCustomTopics(next);
      if (cloudUserRef.current) {
        removeTopicRow(cloudUserRef.current.id, topicId).catch(() => {});
      }
    },
    [customTopics]
  );

  const addRecallNote = useCallback(
    (input: {
      subject: SubjectCode;
      kind: RecallNote['kind'];
      prompt: string;
      answer: string;
    }) => {
      const nowIso = new Date().toISOString();
      const note: RecallNote = {
        id: makeId('note'),
        subject: input.subject,
        kind: input.kind,
        prompt: input.prompt.trim(),
        answer: input.answer.trim(),
        dateKey: snapshot.dateKey,
        mastered: false,
        createdAt: nowIso,
        updatedAt: nowIso,
        syncStatus: 'local',
      };
      const next = [note, ...recallNotes];
      setRecallNotes(next);
      dataAdapter.saveRecallNotes(next);
      if (cloudUserRef.current) {
        pushRecallNote(cloudUserRef.current.id, note).catch(() => {});
      }
    },
    [recallNotes, snapshot.dateKey]
  );

  const toggleRecallMastered = useCallback(
    (id: string) => {
      let changed: RecallNote | null = null;
      const next = recallNotes.map((n) => {
        if (n.id !== id) return n;
        changed = { ...n, mastered: !n.mastered, updatedAt: new Date().toISOString() };
        return changed;
      });
      setRecallNotes(next);
      dataAdapter.saveRecallNotes(next);
      if (cloudUserRef.current && changed) {
        pushRecallNote(cloudUserRef.current.id, changed).catch(() => {});
      }
    },
    [recallNotes]
  );

  const deleteRecallNote = useCallback(
    (id: string) => {
      const next = recallNotes.filter((n) => n.id !== id);
      setRecallNotes(next);
      dataAdapter.saveRecallNotes(next);
      if (cloudUserRef.current) {
        removeRecallNote(cloudUserRef.current.id, id).catch(() => {});
      }
    },
    [recallNotes]
  );

  const toggleDailyRule = useCallback((dateKey: string, ruleId: StudyRule['id']) => {
    setDailyRules((prev) => {
      const dayMap = prev[dateKey] ?? {};
      const updatedDay = {
        ...dayMap,
        [ruleId]: !dayMap[ruleId],
      };
      const next: DailyRuleCheckMap = {
        ...prev,
        [dateKey]: updatedDay,
      };
      dataAdapter.saveDailyRules(next);
      if (cloudUserRef.current) {
        pushDailyRule(cloudUserRef.current.id, dateKey, updatedDay).catch(() => {});
      }
      return next;
    });
  }, []);

  const setExamDayOffset = useCallback(
    (dateKey: string, startMinutes: number, durationMinutes: number) => {
      setExamOffsets((prev) => {
        const offset = {
          recoveryStartMinutes: startMinutes,
          recoveryDurationMinutes: durationMinutes,
        };
        const next: ExamOffsetMap = {
          ...prev,
          [dateKey]: offset,
        };
        dataAdapter.saveExamOffsets(next);
        if (cloudUserRef.current) {
          pushExamOffset(cloudUserRef.current.id, dateKey, offset).catch(() => {});
        }
        return next;
      });
    },
    []
  );

  const setPreviewDateTime = useCallback((epochMs: number) => {
    setPreviewBase({ startRealMs: Date.now(), startSimMs: epochMs });
  }, []);

  const exitPreviewMode = useCallback(() => {
    setPreviewBase(null);
  }, []);

  const exportData = useCallback(() => dataAdapter.exportBackup(), []);

  const importData = useCallback((payload: BackupPayload) => {
    dataAdapter.importBackup(payload);
    setSettings(dataAdapter.getSettings());
    setSessions(dataAdapter.getSessions());
    setTopicProgress(dataAdapter.getTopicProgress());
    setCustomTopics(dataAdapter.getCustomTopics());
    setRecallNotes(dataAdapter.getRecallNotes());
    setDailyRules(dataAdapter.getDailyRules());
    setExamOffsets(dataAdapter.getExamOffsets());
  }, []);

  const resetAllData = useCallback(() => {
    dataAdapter.clearAll();
    setSettings(dataAdapter.getSettings());
    setSessions([]);
    setTopicProgress({});
    setCustomTopics([]);
    setRecallNotes([]);
    setDailyRules({});
    setExamOffsets({});
  }, []);

  const value: AppContextValue = {
    route,
    navigate,
    zenMode,
    setZenMode,
    settings,
    updateSettings,
    snapshot,
    isPreviewMode: Boolean(previewBase),
    previewEpochOffsetMs: previewBase ? previewBase.startSimMs : null,
    setPreviewDateTime,
    exitPreviewMode,
    sessions,
    activeSession,
    checkInCurrentBlock,
    pauseActiveSession,
    resumeActiveSession,
    completeActiveSession,
    addManualSession,
    deleteSession,
    allTopics,
    topicProgress,
    toggleTopic,
    addCustomTopic,
    deleteCustomTopic,
    recallNotes,
    addRecallNote,
    toggleRecallMastered,
    deleteRecallNote,
    dailyRules,
    toggleDailyRule,
    examOffsets,
    setExamDayOffset,
    exportData,
    importData,
    resetAllData,
    cloudUser,
    cloudSyncState,
    cloudLastSyncedAt,
    cloudError,
    authModalOpen,
    openAuthModal,
    closeAuthModal,
    signIn,
    signUp,
    signOut,
    syncNow,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}

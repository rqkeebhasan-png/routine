import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { SUBJECTS } from '../data/studyPlan';
import { computeClockSnapshot, getRhythmCycleState } from '../engine/timerEngine';
import { dataAdapter } from '../services/storage';
import {
  getCurrentCloudUser,
  pushExamOffset,
  pushInterval,
  pushSession,
  pushSettings,
  signInWithEmail,
  signOutCloudUser,
  signUpWithEmail,
  syncFullState,
  type CloudUser,
} from '../services/storage/appwriteSync';
import type {
  AppSettings,
  BackupPayload,
  ExamOffsetMap,
  RhythmCycleState,
  StudySessionRecord,
  SubjectBlock,
  SubjectCode,
  TimerClockSnapshot,
  TimerInterval,
  ViewRoute,
} from '../types';
import { playChime, showBrowserNotification } from '../utils/audio';
import { formatHMS } from '../utils/format';

const VALID_ROUTES: ViewRoute[] = ['timer', 'schedule', 'exams', 'analytics', 'settings'];

function parseHashRoute(): ViewRoute {
  const hash = window.location.hash.replace(/^#\/?/, '').split('?')[0].toLowerCase();
  if (VALID_ROUTES.includes(hash as ViewRoute)) {
    return hash as ViewRoute;
  }
  return 'timer';
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function isCustomSession(s: StudySessionRecord): boolean {
  return s.id.startsWith('custom_');
}

function isManualSession(s: StudySessionRecord): boolean {
  return s.id.startsWith('manual_');
}

function matchesBlock(s: StudySessionRecord, block: SubjectBlock): boolean {
  if (block.isCustom) return s.id === block.id;
  return (
    s.dateKey === block.dateKey &&
    s.blockId === block.id &&
    s.subject === block.subject &&
    !isManualSession(s) &&
    !isCustomSession(s)
  );
}

function toParentBlockId(
  blockId: StudySessionRecord['blockId']
): 'primary' | 'secondary' | 'tertiary' | 'recovery' {
  if (
    blockId === 'primary' ||
    blockId === 'secondary' ||
    blockId === 'tertiary' ||
    blockId === 'recovery'
  ) {
    return blockId;
  }
  return 'primary';
}

interface AppContextValue {
  route: ViewRoute;
  navigate: (route: ViewRoute) => void;
  zenMode: boolean;
  setZenMode: (value: boolean) => void;

  // Settings
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => void;

  // Date-synchronized Asia/Dhaka Clock & Schedule
  snapshot: TimerClockSnapshot;
  isPreviewMode: boolean;
  setPreviewDateTime: (epochMs: number) => void;
  exitPreviewMode: () => void;

  // Dynamic Continuous Per-Subject Blocks & Custom Extra Timers
  todayStudyBlocks: SubjectBlock[];
  todayCustomBlocks: SubjectBlock[];
  selectedBlock: SubjectBlock | null;
  selectBlock: (blockId: SubjectBlock['id']) => void;
  getSessionForBlock: (dateKey: string, block: SubjectBlock) => StudySessionRecord | null;
  selectedSession: StudySessionRecord | null;
  selectedElapsedSeconds: number;
  selectedRemainingSeconds: number;
  selectedProgress: number; // 0..1
  selectedRhythm: RhythmCycleState;

  // Sessions & Timer Controls
  sessions: StudySessionRecord[];
  intervals: TimerInterval[];
  runningSession: StudySessionRecord | null;
  startBlock: (block: SubjectBlock) => void;
  pauseBlock: (block?: SubjectBlock) => void;
  startCustomTimer: (entry: {
    subject: SubjectCode;
    minutes: number;
    parentBlockId?: 'primary' | 'secondary' | 'tertiary' | 'recovery';
  }) => void;
  addManualSession: (entry: {
    dateKey: string;
    subject: SubjectCode;
    minutes: number;
    blockId: StudySessionRecord['blockId'];
  }) => void;

  // Exam Day Recovery Duration Overrides (4–5h per PDF)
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

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [route, setRoute] = useState<ViewRoute>(() => parseHashRoute());
  const [zenMode, setZenMode] = useState(false);

  const [settings, setSettings] = useState<AppSettings>(() => dataAdapter.getSettings());
  const [sessions, setSessions] = useState<StudySessionRecord[]>(() => dataAdapter.getSessions());
  const [intervals, setIntervals] = useState<TimerInterval[]>(() => dataAdapter.getIntervals());
  const [examOffsets, setExamOffsets] = useState<ExamOffsetMap>(() => dataAdapter.getExamOffsets());
  const [selectedBlockId, setSelectedBlockId] = useState<SubjectBlock['id'] | null>(null);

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

  // Optional Date/Time Preview Simulator (does NOT write to live session logs)
  const [previewBase, setPreviewBase] = useState<{ startRealMs: number; startSimMs: number } | null>(
    null
  );
  const [realNowMs, setRealNowMs] = useState<number>(() => Date.now());

  // 1-second aligned tick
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

  // Hash router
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

  // Theme & lang classes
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
      computeClockSnapshot(effectiveNowMs, {
        timezoneLock: settings.timezoneLock,
        examOffsets,
        defaultRecoveryDurationMinutes: settings.examRecoveryDurationMinutes,
      }),
    [effectiveNowMs, settings.timezoneLock, examOffsets, settings.examRecoveryDurationMinutes]
  );

  // Today's dynamic continuous study blocks (ONLY today's!)
  const todayStudyBlocks = useMemo(
    () => snapshot.schedule.blocks.filter((b) => b.kind === 'study'),
    [snapshot.schedule.blocks]
  );

  // Today's persisted custom extra-study timers (rebuilt cleanly from sessions so progress always persists)
  const todayCustomBlocks = useMemo<SubjectBlock[]>(() => {
    const customSessions = sessions
      .filter((s) => s.dateKey === snapshot.dateKey && isCustomSession(s))
      .slice()
      .sort((a, b) => Date.parse(a.checkedInAt) - Date.parse(b.checkedInAt));

    const countBySubject: Record<string, number> = {};
    return customSessions.map((s) => {
      const idx = (countBySubject[s.subject] ?? 0) + 1;
      countBySubject[s.subject] = idx;
      const mins = Math.max(1, s.plannedMinutes);
      return {
        id: s.id as `custom_${string}`,
        kind: 'study',
        isCustom: true,
        parentBlockId: toParentBlockId(s.blockId),
        dateKey: s.dateKey,
        order: idx,
        subject: s.subject,
        labelEn: `Custom Timer #${idx}`,
        labelBn: `কাস্টম টাইমার #${idx}`,
        durationHours: Number((mins / 60).toFixed(2)),
        durationMinutes: mins,
        durationSeconds: mins * 60,
      };
    });
  }, [sessions, snapshot.dateKey]);

  const allTodayBlocks = useMemo(
    () => [...todayStudyBlocks, ...todayCustomBlocks],
    [todayStudyBlocks, todayCustomBlocks]
  );

  // Auto-select appropriate block when date rolls over at midnight Asia/Dhaka
  const prevDateKeyRef = useRef<string>(snapshot.dateKey);
  useEffect(() => {
    if (prevDateKeyRef.current !== snapshot.dateKey) {
      prevDateKeyRef.current = snapshot.dateKey;
      setSelectedBlockId(null);
    }
  }, [snapshot.dateKey]);

  const selectedBlock = useMemo<SubjectBlock | null>(() => {
    if (allTodayBlocks.length === 0) return null;
    if (selectedBlockId) {
      const match = allTodayBlocks.find((b) => b.id === selectedBlockId);
      if (match) return match;
    }
    // Prefer a currently running block on today's date (fixed or custom)
    const running = allTodayBlocks.find((b) =>
      sessions.some((s) => matchesBlock(s, b) && s.status === 'active')
    );
    if (running) return running;
    // Otherwise prefer first incomplete fixed block, then first incomplete custom block
    const incomplete = allTodayBlocks.find(
      (b) => !sessions.some((s) => matchesBlock(s, b) && s.completed)
    );
    return incomplete ?? allTodayBlocks[0];
  }, [allTodayBlocks, selectedBlockId, sessions]);

  const getSessionForBlock = useCallback(
    (dateKey: string, block: SubjectBlock): StudySessionRecord | null => {
      const target = block.dateKey === dateKey ? block : { ...block, dateKey };
      const exact = sessions.find((s) => matchesBlock(s, target));
      return exact ?? null;
    },
    [sessions]
  );

  // Sum all logged seconds for a block (manual offline entries count only on fixed blocks to avoid double-counting)
  const getTotalLoggedSecondsForBlock = useCallback(
    (dateKey: string, block: SubjectBlock): number => {
      const primarySession = getSessionForBlock(dateKey, block);
      if (block.isCustom) {
        return primarySession?.focusedSeconds ?? 0;
      }
      const manualSec = sessions
        .filter(
          (s) =>
            isManualSession(s) &&
            s.dateKey === dateKey &&
            s.subject === block.subject
        )
        .reduce((acc, s) => acc + s.focusedSeconds, 0);
      return (primarySession?.focusedSeconds ?? 0) + manualSec;
    },
    [sessions, getSessionForBlock]
  );

  const selectedSession = useMemo(
    () => (selectedBlock ? getSessionForBlock(snapshot.dateKey, selectedBlock) : null),
    [selectedBlock, snapshot.dateKey, getSessionForBlock]
  );

  const selectedElapsedSeconds = useMemo(
    () => (selectedBlock ? getTotalLoggedSecondsForBlock(snapshot.dateKey, selectedBlock) : 0),
    [selectedBlock, snapshot.dateKey, getTotalLoggedSecondsForBlock]
  );

  const selectedRemainingSeconds = useMemo(() => {
    if (!selectedBlock) return 0;
    return Math.max(0, selectedBlock.durationSeconds - selectedElapsedSeconds);
  }, [selectedBlock, selectedElapsedSeconds]);

  const selectedProgress = useMemo(() => {
    if (!selectedBlock || selectedBlock.durationSeconds <= 0) return 0;
    return Math.min(1, Math.max(0, selectedElapsedSeconds / selectedBlock.durationSeconds));
  }, [selectedBlock, selectedElapsedSeconds]);

  const selectedRhythm = useMemo(
    () => getRhythmCycleState(selectedElapsedSeconds),
    [selectedElapsedSeconds]
  );

  const runningSession = useMemo(
    () => sessions.find((s) => s.status === 'active' && !s.id.startsWith('manual_')) ?? null,
    [sessions]
  );

  // Dynamic browser tab title
  useEffect(() => {
    const isBn = settings.language === 'bn';
    if (selectedBlock) {
      const label = isBn ? SUBJECTS[selectedBlock.subject].shortBn : selectedBlock.subject;
      document.title = `${formatHMS(selectedRemainingSeconds, settings.numerals)} · ${label} — Daily Study Timer`;
    } else if (snapshot.schedule.exam) {
      document.title = `${isBn ? snapshot.schedule.exam.titleBn : snapshot.schedule.exam.titleEn} — Daily Study Timer`;
    } else {
      document.title = isBn ? 'PSTU CSE · দৈনিক পড়ার টাইমার' : 'PSTU CSE · Daily Study Timer';
    }
  }, [selectedBlock, selectedRemainingSeconds, snapshot.schedule.exam, settings.language, settings.numerals]);

  // Keep Screen Wake Lock while Zen Mode or actively studying
  useEffect(() => {
    if (!settings.wakeLockEnabled && !zenMode) return;
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;
    if (!zenMode && !runningSession) return;

    (
      navigator as Navigator & {
        wakeLock: { request: (t: 'screen') => Promise<WakeLockSentinel> };
      }
    ).wakeLock
      .request('screen')
      .then((s) => {
        if (cancelled) s.release().catch(() => {});
        else sentinel = s;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      sentinel?.release().catch(() => {});
    };
  }, [settings.wakeLockEnabled, zenMode, runningSession]);

  // Live 1-second timer tick for the currently running continuous subject block
  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;
  const intervalsRef = useRef(intervals);
  intervalsRef.current = intervals;
  const runningRef = useRef(runningSession);
  runningRef.current = runningSession;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  useEffect(() => {
    if (previewBase) return; // Don't tick live sessions during date preview
    const id = window.setInterval(() => {
      const current = runningRef.current;
      if (!current) return;

      // Auto-pause if real Asia/Dhaka date rolled over past the session's date!
      if (current.dateKey !== snapshotRef.current.dateKey) {
        const paused: StudySessionRecord = {
          ...current,
          status: 'paused',
          lastUpdatedAt: new Date().toISOString(),
        };
        const nextList = sessionsRef.current.map((s) => (s.id === current.id ? paused : s));
        setSessions(nextList);
        dataAdapter.saveSessions(nextList);
        if (cloudUserRef.current) {
          pushSession(cloudUserRef.current.id, paused).catch(() => {});
        }
        // Close any active interval cleanly on midnight rollover
        const closedRollover: TimerInterval[] = [];
        const nextIvRoll = intervalsRef.current.map((iv) => {
          if (!iv.isActive) return iv;
          const closed = { ...iv, isActive: false, endAt: new Date().toISOString() };
          closedRollover.push(closed);
          return closed;
        });
        if (closedRollover.length > 0) {
          setIntervals(nextIvRoll);
          dataAdapter.saveIntervals(nextIvRoll);
          if (cloudUserRef.current) {
            closedRollover.forEach((iv) => pushInterval(cloudUserRef.current!.id, iv).catch(() => {}));
          }
        }
        return;
      }

      const nowIso = new Date().toISOString();
      const nextFocused = current.focusedSeconds + 1;
      const targetSec = current.plannedMinutes * 60;
      const reachedEnd = nextFocused >= targetSec;

      const updated: StudySessionRecord = {
        ...current,
        focusedSeconds: reachedEnd ? targetSec : nextFocused,
        cyclesCompleted: Math.floor((reachedEnd ? targetSec : nextFocused) / 3000),
        completed: reachedEnd,
        status: reachedEnd ? 'completed' : 'active',
        lastUpdatedAt: nowIso,
      };

      // Update active timer activity interval live
      let changedIv: TimerInterval | null = null;
      const nextIntervals = intervalsRef.current.map((iv) => {
        if (
          !iv.isActive ||
          iv.dateKey !== current.dateKey ||
          iv.subject !== current.subject ||
          iv.blockId !== current.blockId
        ) {
          return iv;
        }
        changedIv = {
          ...iv,
          endAt: nowIso,
          durationSeconds: iv.durationSeconds + 1,
          isActive: !reachedEnd,
        };
        return changedIv;
      });
      if (changedIv) {
        setIntervals(nextIntervals);
        if (reachedEnd || nextFocused % 10 === 0) {
          dataAdapter.saveIntervals(nextIntervals);
        }
        if (cloudUserRef.current && (reachedEnd || nextFocused % 30 === 0)) {
          pushInterval(cloudUserRef.current.id, changedIv).catch(() => {});
        }
      }

      // Chime & optional notification on 50m/10m rhythm mark or full block completion
      const st = settingsRef.current;
      if (reachedEnd) {
        if (st.soundEnabled) playChime(st.chimeStyle, st.soundVolume);
        if (st.notificationsEnabled) {
          showBrowserNotification(
            st.language === 'bn' ? 'ব্লক সম্পন্ন হয়েছে!' : 'Subject Block Complete!',
            `${st.language === 'bn' ? SUBJECTS[current.subject].nameBn : SUBJECTS[current.subject].nameEn} — ${current.plannedMinutes}m`
          );
        }
      } else {
        const prevPhase = getRhythmCycleState(current.focusedSeconds).kind;
        const nextPhase = getRhythmCycleState(nextFocused).kind;
        if (prevPhase !== nextPhase) {
          if (st.soundEnabled) playChime(st.chimeStyle, st.soundVolume);
          if (st.notificationsEnabled) {
            showBrowserNotification(
              nextPhase === 'break'
                ? st.language === 'bn'
                  ? '১০ মিনিট বিরতি (৫০/১০)'
                  : '10-Minute Break (50/10)'
                : st.language === 'bn'
                  ? 'আবার ফোকাস শুরু'
                  : 'Back to Focus',
              SUBJECTS[current.subject].nameEn
            );
          }
        }
      }

      const nextList = sessionsRef.current.map((s) => (s.id === current.id ? updated : s));
      setSessions(nextList);

      if (reachedEnd || nextFocused % 10 === 0) {
        dataAdapter.saveSessions(nextList);
      }
      if (cloudUserRef.current && (reachedEnd || nextFocused % 30 === 0)) {
        pushSession(cloudUserRef.current.id, updated).catch(() => {});
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [previewBase]);

  // Appwrite full sync
  const runFullSync = useCallback(async (user: CloudUser) => {
    setCloudSyncState('syncing');
    setCloudError(null);
    try {
      const localBackup = dataAdapter.exportBackup();
      const merged = await syncFullState(user.id, localBackup);
      dataAdapter.saveSettings(merged.settings);
      dataAdapter.saveSessions(merged.sessions);
      dataAdapter.saveIntervals(merged.intervals);
      dataAdapter.saveExamOffsets(merged.examOffsets);

      setSettings(merged.settings);
      setSessions(merged.sessions);
      setIntervals(merged.intervals);
      setExamOffsets(merged.examOffsets);
      setCloudLastSyncedAt(merged.syncedAt);
      setCloudSyncState('synced');
    } catch (err) {
      setCloudSyncState('error');
      setCloudError(err instanceof Error ? err.message : 'Cloud sync failed');
    }
  }, []);

  // Silent session restore guarded by hint flag (zero guest 401 noise)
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

  // Auto-sync on reconnect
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

  // Settings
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

  const selectBlock = useCallback((blockId: SubjectBlock['id']) => {
    setSelectedBlockId(blockId);
  }, []);

  // Start / Resume a continuous dynamic subject block or custom timer (auto-pauses any other active session!)
  const startBlock = useCallback(
    (block: SubjectBlock) => {
      if (previewBase) return; // Don't write fake sessions while previewing dates
      if (block.kind !== 'study') return;

      setSelectedBlockId(block.id);
      const nowIso = new Date().toISOString();
      const persistedBlockId = block.isCustom
        ? block.parentBlockId ?? 'primary'
        : toParentBlockId(block.id as StudySessionRecord['blockId']);

      // Pause any other active session
      const pausedOthers: StudySessionRecord[] = [];
      let nextList = sessions.map((s) => {
        const isSameBlock = matchesBlock(s, block);
        if (s.status === 'active' && !isSameBlock && !isManualSession(s)) {
          const paused: StudySessionRecord = {
            ...s,
            status: 'paused',
            lastUpdatedAt: nowIso,
          };
          pausedOthers.push(paused);
          return paused;
        }
        return s;
      });

      const existing = nextList.find((s) => matchesBlock(s, block));

      let target: StudySessionRecord;
      if (existing) {
        target = {
          ...existing,
          plannedMinutes: block.durationMinutes,
          status: 'active',
          completed: false,
          lastUpdatedAt: nowIso,
        };
        nextList = nextList.map((s) => (s.id === existing.id ? target : s));
      } else {
        target = {
          id: block.isCustom ? block.id : makeId('blk'),
          dateKey: block.dateKey,
          blockId: persistedBlockId,
          subject: block.subject,
          plannedMinutes: block.durationMinutes,
          focusedSeconds: 0,
          missedSeconds: 0,
          cyclesCompleted: 0,
          checkedInAt: nowIso,
          lastUpdatedAt: nowIso,
          completed: false,
          status: 'active',
          syncStatus: 'local',
        };
        nextList = [target, ...nextList];
      }

      setSessions(nextList);
      dataAdapter.saveSessions(nextList);

      // Close any previously active intervals and open a fresh interval for this start
      const closedIvs: TimerInterval[] = [];
      const newInterval: TimerInterval = {
        id: makeId('iv'),
        dateKey: block.dateKey,
        subject: block.subject,
        blockId: persistedBlockId,
        startAt: nowIso,
        endAt: nowIso,
        durationSeconds: 0,
        isActive: true,
        syncStatus: 'local',
      };
      const nextIntervals = [
        newInterval,
        ...intervalsRef.current.map((iv) => {
          if (!iv.isActive) return iv;
          const closed: TimerInterval = { ...iv, isActive: false, endAt: nowIso };
          closedIvs.push(closed);
          return closed;
        }),
      ];
      setIntervals(nextIntervals);
      dataAdapter.saveIntervals(nextIntervals);

      if (cloudUserRef.current) {
        const uid = cloudUserRef.current.id;
        pushSession(uid, target).catch(() => {});
        pausedOthers.forEach((p) => pushSession(uid, p).catch(() => {}));
        pushInterval(uid, newInterval).catch(() => {});
        closedIvs.forEach((iv) => pushInterval(uid, iv).catch(() => {}));
      }
    },
    [previewBase, sessions]
  );

  // Create and immediately start a custom extra-study timer under a subject
  const startCustomTimer = useCallback(
    (entry: {
      subject: SubjectCode;
      minutes: number;
      parentBlockId?: 'primary' | 'secondary' | 'tertiary' | 'recovery';
    }) => {
      if (previewBase) return;
      const clampedMinutes = Math.max(1, Math.min(720, Math.round(entry.minutes)));
      const nowIso = new Date().toISOString();
      const dateKey = snapshotRef.current.dateKey;
      const customId = makeId('custom') as `custom_${string}`;
      const persistedBlockId = entry.parentBlockId ?? 'primary';

      // Pause any currently active session
      const pausedOthers: StudySessionRecord[] = [];
      const pausedList = sessions.map((s) => {
        if (s.status === 'active' && !isManualSession(s)) {
          const paused: StudySessionRecord = {
            ...s,
            status: 'paused',
            lastUpdatedAt: nowIso,
          };
          pausedOthers.push(paused);
          return paused;
        }
        return s;
      });

      const target: StudySessionRecord = {
        id: customId,
        dateKey,
        blockId: persistedBlockId,
        subject: entry.subject,
        plannedMinutes: clampedMinutes,
        focusedSeconds: 0,
        missedSeconds: 0,
        cyclesCompleted: 0,
        checkedInAt: nowIso,
        lastUpdatedAt: nowIso,
        completed: false,
        status: 'active',
        syncStatus: 'local',
      };

      const nextList = [target, ...pausedList];
      setSessions(nextList);
      dataAdapter.saveSessions(nextList);
      setSelectedBlockId(customId);

      // Close any active intervals and open a fresh one for this custom timer
      const closedIvs: TimerInterval[] = [];
      const newInterval: TimerInterval = {
        id: makeId('iv'),
        dateKey,
        subject: entry.subject,
        blockId: persistedBlockId,
        startAt: nowIso,
        endAt: nowIso,
        durationSeconds: 0,
        isActive: true,
        syncStatus: 'local',
      };
      const nextIntervals = [
        newInterval,
        ...intervalsRef.current.map((iv) => {
          if (!iv.isActive) return iv;
          const closed: TimerInterval = { ...iv, isActive: false, endAt: nowIso };
          closedIvs.push(closed);
          return closed;
        }),
      ];
      setIntervals(nextIntervals);
      dataAdapter.saveIntervals(nextIntervals);

      if (cloudUserRef.current) {
        const uid = cloudUserRef.current.id;
        pushSession(uid, target).catch(() => {});
        pausedOthers.forEach((p) => pushSession(uid, p).catch(() => {}));
        pushInterval(uid, newInterval).catch(() => {});
        closedIvs.forEach((iv) => pushInterval(uid, iv).catch(() => {}));
      }
    },
    [previewBase, sessions]
  );

  const pauseBlock = useCallback(
    (block?: SubjectBlock) => {
      const target = block
        ? getSessionForBlock(block.dateKey, block)
        : runningSession ?? selectedSession;
      if (!target || target.status !== 'active') return;
      const nowIso = new Date().toISOString();
      const updated: StudySessionRecord = {
        ...target,
        status: 'paused',
        lastUpdatedAt: nowIso,
      };
      const next = sessions.map((s) => (s.id === target.id ? updated : s));
      setSessions(next);
      dataAdapter.saveSessions(next);

      const closedIvs: TimerInterval[] = [];
      const nextIntervals = intervalsRef.current.map((iv) => {
        if (!iv.isActive) return iv;
        const closed: TimerInterval = { ...iv, isActive: false, endAt: nowIso };
        closedIvs.push(closed);
        return closed;
      });
      setIntervals(nextIntervals);
      dataAdapter.saveIntervals(nextIntervals);

      if (cloudUserRef.current) {
        const uid = cloudUserRef.current.id;
        pushSession(uid, updated).catch(() => {});
        closedIvs.forEach((iv) => pushInterval(uid, iv).catch(() => {}));
      }
    },
    [getSessionForBlock, runningSession, selectedSession, sessions]
  );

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
    setIntervals(dataAdapter.getIntervals());
    setExamOffsets(dataAdapter.getExamOffsets());
  }, []);

  const resetAllData = useCallback(() => {
    dataAdapter.clearAll();
    setSettings(dataAdapter.getSettings());
    setSessions([]);
    setIntervals([]);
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
    setPreviewDateTime,
    exitPreviewMode,
    todayStudyBlocks,
    todayCustomBlocks,
    selectedBlock,
    selectBlock,
    getSessionForBlock,
    selectedSession,
    selectedElapsedSeconds,
    selectedRemainingSeconds,
    selectedProgress,
    selectedRhythm,
    sessions,
    intervals,
    runningSession,
    startBlock,
    pauseBlock,
    startCustomTimer,
    addManualSession,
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

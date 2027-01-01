import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { SUBJECTS } from '../data/studyPlan';
import {
  computeClockSnapshot,
  getCompletedFixedSubjects,
  getRhythmCycleState,
  isValidDateKey,
  resolveDailySchedule,
  toEpochMs,
} from '../engine/timerEngine';
import { dataAdapter } from '../services/storage';
import { mergeIntervals, mergeSessions } from '../services/storage/syncUtils';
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

function getManualSecondsFor(
  sessions: StudySessionRecord[],
  dateKey: string,
  subject: SubjectCode
): number {
  return sessions
    .filter((s) => isManualSession(s) && s.dateKey === dateKey && s.subject === subject)
    .reduce((acc, s) => acc + (Number.isFinite(s.focusedSeconds) ? s.focusedSeconds : 0), 0);
}

function reconcileOrphanedSessions(raw: StudySessionRecord[]): {
  list: StudySessionRecord[];
  changed: boolean;
} {
  let changed = false;
  const list = raw.map((s) => {
    if (s.status !== 'active') return s;
    changed = true;
    return {
      ...s,
      status: 'paused' as const,
      // Keep original lastUpdatedAt so crash/close gaps never inflate duration
      lastUpdatedAt: s.lastUpdatedAt || new Date().toISOString(),
    };
  });
  return { list, changed };
}

function reconcileOrphanedIntervals(raw: TimerInterval[]): {
  list: TimerInterval[];
  changed: boolean;
} {
  let changed = false;
  const list = raw.map((iv) => {
    if (!iv.isActive) return iv;
    changed = true;
    return {
      ...iv,
      isActive: false,
      // Keep recorded endAt so crash/close gaps never stretch timeline bars
      endAt: iv.endAt || iv.startAt,
    };
  });
  return { list, changed };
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
  completedFixedSubjects: SubjectCode[];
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
  }) => boolean;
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
  const [sessions, setSessions] = useState<StudySessionRecord[]>(() => {
    const { list, changed } = reconcileOrphanedSessions(dataAdapter.getSessions());
    if (changed) dataAdapter.saveSessions(list);
    return list;
  });
  const [intervals, setIntervals] = useState<TimerInterval[]>(() => {
    const { list, changed } = reconcileOrphanedIntervals(dataAdapter.getIntervals());
    if (changed) dataAdapter.saveIntervals(list);
    return list;
  });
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

  // Synchronous refs to eliminate stale-closure lost updates between tick, actions, and sync
  const sessionsRef = useRef<StudySessionRecord[]>(sessions);
  const intervalsRef = useRef<TimerInterval[]>(intervals);
  const settingsRef = useRef<AppSettings>(settings);
  const examOffsetsRef = useRef<ExamOffsetMap>(examOffsets);
  const activeIntervalIdRef = useRef<string | null>(null);
  const syncGenRef = useRef<number>(0);
  const syncInFlightRef = useRef<boolean>(false);

  settingsRef.current = settings;
  examOffsetsRef.current = examOffsets;

  const commitSessions = useCallback((next: StudySessionRecord[], persist = true) => {
    sessionsRef.current = next;
    setSessions(next);
    if (persist) dataAdapter.saveSessions(next);
  }, []);

  const commitIntervals = useCallback((next: TimerInterval[], persist = true) => {
    intervalsRef.current = next;
    setIntervals(next);
    if (persist) dataAdapter.saveIntervals(next);
  }, []);

  // Flush unsaved ticks on tab hide / page close so up to 9s of focus time are never lost
  useEffect(() => {
    const flush = () => {
      dataAdapter.saveSessions(sessionsRef.current);
      dataAdapter.saveIntervals(intervalsRef.current);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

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

  const clockBase = useMemo(
    () =>
      computeClockSnapshot(effectiveNowMs, {
        timezoneLock: settings.timezoneLock,
        examOffsets,
        defaultRecoveryDurationMinutes: settings.examRecoveryDurationMinutes,
      }),
    [effectiveNowMs, settings.timezoneLock, examOffsets, settings.examRecoveryDurationMinutes]
  );

  // Stabilize schedule by dateKey/overrides so child components and modals don't reset every 1s
  const stableSchedule = useMemo(
    () =>
      resolveDailySchedule(clockBase.dateKey, {
        examOffsets,
        defaultRecoveryDurationMinutes: settings.examRecoveryDurationMinutes,
      }),
    [clockBase.dateKey, examOffsets, settings.examRecoveryDurationMinutes]
  );

  const snapshot = useMemo(
    () => ({
      ...clockBase,
      schedule: stableSchedule,
    }),
    [clockBase, stableSchedule]
  );

  // Today's dynamic continuous study blocks (ONLY today's!)
  const todayStudyBlocks = useMemo(
    () => stableSchedule.blocks.filter((b) => b.kind === 'study'),
    [stableSchedule]
  );

  // Subjects whose fixed main timer for today is completed (gates custom extra timers)
  const completedFixedSubjects = useMemo<SubjectCode[]>(
    () => getCompletedFixedSubjects(snapshot.dateKey, todayStudyBlocks, sessions),
    [snapshot.dateKey, todayStudyBlocks, sessions]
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
  const activeSelectedBlockId =
    prevDateKeyRef.current !== snapshot.dateKey ? null : selectedBlockId;

  useEffect(() => {
    if (prevDateKeyRef.current !== snapshot.dateKey) {
      prevDateKeyRef.current = snapshot.dateKey;
      setSelectedBlockId(null);
    }
  }, [snapshot.dateKey]);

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
      return (primarySession?.focusedSeconds ?? 0) + getManualSecondsFor(sessions, dateKey, block.subject);
    },
    [sessions, getSessionForBlock]
  );

  const selectedBlock = useMemo<SubjectBlock | null>(() => {
    if (allTodayBlocks.length === 0) return null;
    if (activeSelectedBlockId) {
      const match = allTodayBlocks.find((b) => b.id === activeSelectedBlockId);
      if (match) return match;
    }
    // Prefer a currently running block on today's date (fixed or custom)
    const running = allTodayBlocks.find((b) =>
      sessions.some((s) => matchesBlock(s, b) && s.status === 'active')
    );
    if (running) return running;
    // Otherwise prefer first incomplete block using actual logged seconds (including manual entries)
    const incomplete = allTodayBlocks.find(
      (b) => getTotalLoggedSecondsForBlock(snapshot.dateKey, b) < b.durationSeconds
    );
    return incomplete ?? allTodayBlocks[0];
  }, [allTodayBlocks, activeSelectedBlockId, sessions, getTotalLoggedSecondsForBlock, snapshot.dateKey]);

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
  const runningRef = useRef(runningSession);
  runningRef.current = runningSession;
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const todayStudyBlocksRef = useRef(todayStudyBlocks);
  todayStudyBlocksRef.current = todayStudyBlocks;

  useEffect(() => {
    if (previewBase) return; // Don't tick live sessions during date preview
    const id = window.setInterval(() => {
      const current = sessionsRef.current.find((s) => s.status === 'active' && !isManualSession(s));
      if (!current) return;

      // Auto-pause if real Asia/Dhaka date rolled over past the session's date!
      if (current.dateKey !== snapshotRef.current.dateKey) {
        const midnightEndMs = toEpochMs(current.dateKey, 1440, settingsRef.current.timezoneLock) - 1000;
        const lastMs = Date.parse(current.lastUpdatedAt) || midnightEndMs;
        const clampedRolloverIso = new Date(Math.min(lastMs, midnightEndMs)).toISOString();

        const paused: StudySessionRecord = {
          ...current,
          status: 'paused',
          lastUpdatedAt: clampedRolloverIso,
        };
        const nextList = sessionsRef.current.map((s) => (s.id === current.id ? paused : s));
        commitSessions(nextList, true);
        if (cloudUserRef.current) {
          pushSession(cloudUserRef.current.id, paused).catch(() => {});
        }
        // Close any active interval cleanly clamped to the previous day
        const closedRollover: TimerInterval[] = [];
        const nextIvRoll = intervalsRef.current.map((iv) => {
          if (!iv.isActive) return iv;
          const closed = { ...iv, isActive: false, endAt: clampedRolloverIso };
          closedRollover.push(closed);
          return closed;
        });
        activeIntervalIdRef.current = null;
        if (closedRollover.length > 0) {
          commitIntervals(nextIvRoll, true);
          if (cloudUserRef.current) {
            closedRollover.forEach((iv) => pushInterval(cloudUserRef.current!.id, iv).catch(() => {}));
          }
        }
        return;
      }

      const nowIso = new Date().toISOString();
      const targetSec = Math.max(0, current.plannedMinutes * 60);
      const manualSec = isCustomSession(current)
        ? 0
        : getManualSecondsFor(sessionsRef.current, current.dateKey, current.subject);
      const prevTotal = current.focusedSeconds + manualSec;
      const nextFocused = current.focusedSeconds + 1;
      const reachedEnd = targetSec > 0 && nextFocused + manualSec >= targetSec;
      const cappedFocused = reachedEnd
        ? Math.max(current.focusedSeconds, Math.max(0, targetSec - manualSec))
        : nextFocused;

      const updated: StudySessionRecord = {
        ...current,
        focusedSeconds: cappedFocused,
        cyclesCompleted: Math.floor(cappedFocused / 3000),
        completed: reachedEnd,
        status: reachedEnd ? 'completed' : 'active',
        lastUpdatedAt: nowIso,
      };

      // Update ONLY the tracked active interval ID (prevents custom vs fixed collision)
      const trackedId = activeIntervalIdRef.current;
      let changedIv: TimerInterval | null = null;
      const nextIntervals = intervalsRef.current.map((iv) => {
        if (!iv.isActive) return iv;
        const matchesTracked = trackedId
          ? iv.id === trackedId
          : iv.dateKey === current.dateKey &&
            iv.subject === current.subject &&
            iv.blockId === current.blockId;
        if (!matchesTracked || changedIv) return iv;
        changedIv = {
          ...iv,
          endAt: nowIso,
          durationSeconds: iv.durationSeconds + (cappedFocused > current.focusedSeconds ? 1 : 0),
          isActive: !reachedEnd,
        };
        return changedIv;
      });
      if (reachedEnd) {
        activeIntervalIdRef.current = null;
      }

      // Commit state and localStorage FIRST so audio/notification errors can never hang the timer
      const nextList = sessionsRef.current.map((s) => (s.id === current.id ? updated : s));
      const shouldPersist = reachedEnd || cappedFocused % 10 === 0;
      commitSessions(nextList, shouldPersist);
      if (changedIv) {
        commitIntervals(nextIntervals, shouldPersist);
      }

      if (cloudUserRef.current && (reachedEnd || cappedFocused % 30 === 0)) {
        const uid = cloudUserRef.current.id;
        pushSession(uid, updated).catch(() => {});
        if (changedIv) pushInterval(uid, changedIv).catch(() => {});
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
        const prevPhase = getRhythmCycleState(prevTotal).kind;
        const nextPhase = getRhythmCycleState(cappedFocused + manualSec).kind;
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
    }, 1000);
    return () => window.clearInterval(id);
  }, [previewBase, commitSessions, commitIntervals]);

  // Appwrite full sync with serialization, sign-out/reset guard, and live re-merge
  const runFullSync = useCallback(async (user: CloudUser) => {
    if (syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    const gen = ++syncGenRef.current;
    setCloudSyncState('syncing');
    setCloudError(null);
    try {
      // Flush latest live in-memory refs so sync never starts from a 10s-stale disk snapshot
      const localBackup: BackupPayload = {
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        settings: settingsRef.current,
        sessions: sessionsRef.current,
        intervals: intervalsRef.current,
        examOffsets: examOffsetsRef.current,
      };
      dataAdapter.saveSettings(localBackup.settings);
      dataAdapter.saveSessions(localBackup.sessions);
      dataAdapter.saveIntervals(localBackup.intervals ?? []);
      dataAdapter.saveExamOffsets(localBackup.examOffsets);

      const merged = await syncFullState(user.id, localBackup);

      // Discard result if user signed out, switched account, or reset data while in flight
      if (syncGenRef.current !== gen || cloudUserRef.current?.id !== user.id) {
        return;
      }

      // Re-merge against current live refs so ticks/actions during sync are never overwritten
      const finalSessions = mergeSessions(sessionsRef.current, merged.sessions);
      const finalIntervals = mergeIntervals(intervalsRef.current, merged.intervals);
      const localSettingsTime = Date.parse(settingsRef.current.updatedAt || '') || 0;
      const mergedSettingsTime = Date.parse(merged.settings.updatedAt || '') || 0;
      const finalSettings =
        localSettingsTime > mergedSettingsTime ? settingsRef.current : merged.settings;

      const finalOffsets: ExamOffsetMap = { ...merged.examOffsets };
      for (const [dKey, loc] of Object.entries(examOffsetsRef.current)) {
        const rem = finalOffsets[dKey];
        const locTime = Date.parse(loc.updatedAt || '') || 0;
        const remTime = Date.parse(rem?.updatedAt || '') || 0;
        if (!rem || locTime > remTime) {
          finalOffsets[dKey] = loc;
        }
      }

      dataAdapter.saveSettings(finalSettings);
      settingsRef.current = finalSettings;
      setSettings(finalSettings);
      commitSessions(finalSessions, true);
      commitIntervals(finalIntervals, true);
      dataAdapter.saveExamOffsets(finalOffsets);
      examOffsetsRef.current = finalOffsets;
      setExamOffsets(finalOffsets);
      setCloudLastSyncedAt(merged.syncedAt);
      setCloudSyncState('synced');
    } catch (err) {
      if (syncGenRef.current === gen && cloudUserRef.current?.id === user.id) {
        setCloudSyncState('error');
        setCloudError(err instanceof Error ? err.message : 'Cloud sync failed');
      }
    } finally {
      syncInFlightRef.current = false;
    }
  }, [commitSessions, commitIntervals]);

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
    syncGenRef.current += 1;
    cloudUserRef.current = null;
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
      settingsRef.current = next;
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

      const currentSessions = sessionsRef.current;
      // Enforce gating even for existing/synced/restored custom timers
      if (block.isCustom) {
        const unlocked = getCompletedFixedSubjects(
          snapshotRef.current.dateKey,
          todayStudyBlocksRef.current,
          currentSessions
        );
        if (!unlocked.includes(block.subject)) return;
      }

      setSelectedBlockId(block.id);
      const nowIso = new Date().toISOString();
      const persistedBlockId = block.isCustom
        ? block.parentBlockId ?? 'primary'
        : toParentBlockId(block.id as StudySessionRecord['blockId']);

      // Pause any other active session
      const pausedOthers: StudySessionRecord[] = [];
      let nextList = currentSessions.map((s) => {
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
      const manualSec = block.isCustom
        ? 0
        : getManualSecondsFor(nextList, block.dateKey, block.subject);
      if (existing && existing.focusedSeconds + manualSec >= block.durationSeconds) {
        return; // Already complete for the current target duration
      }

      let target: StudySessionRecord;
      if (existing) {
        target = {
          ...existing,
          plannedMinutes: block.durationMinutes,
          status: 'active',
          completed: false,
          lastUpdatedAt: nowIso,
        };
        nextList = [target, ...nextList.filter((s) => s.id !== existing.id)];
      } else {
        target = {
          id: block.isCustom
            ? block.id
            : `blk_${block.dateKey}_${persistedBlockId}_${block.subject}`,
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

      commitSessions(nextList, true);

      // Close any previously active intervals and open a fresh tracked interval for this start
      const closedIvs: TimerInterval[] = [];
      const newIntervalId = makeId('iv');
      const newInterval: TimerInterval = {
        id: newIntervalId,
        dateKey: block.dateKey,
        subject: block.subject,
        blockId: persistedBlockId,
        startAt: nowIso,
        endAt: nowIso,
        durationSeconds: 0,
        isActive: true,
        syncStatus: 'local',
      };
      activeIntervalIdRef.current = newIntervalId;
      const nextIntervals = [
        newInterval,
        ...intervalsRef.current.map((iv) => {
          if (!iv.isActive) return iv;
          const closed: TimerInterval = { ...iv, isActive: false, endAt: nowIso };
          closedIvs.push(closed);
          return closed;
        }),
      ];
      commitIntervals(nextIntervals, true);

      if (cloudUserRef.current) {
        const uid = cloudUserRef.current.id;
        pushSession(uid, target).catch(() => {});
        pausedOthers.forEach((p) => pushSession(uid, p).catch(() => {}));
        pushInterval(uid, newInterval).catch(() => {});
        closedIvs.forEach((iv) => pushInterval(uid, iv).catch(() => {}));
      }
    },
    [previewBase, commitSessions, commitIntervals]
  );

  // Create and immediately start a custom extra-study timer under a subject
  // Strictly allowed ONLY after that subject's fixed main timer for today is completed.
  const startCustomTimer = useCallback(
    (entry: {
      subject: SubjectCode;
      minutes: number;
      parentBlockId?: 'primary' | 'secondary' | 'tertiary' | 'recovery';
    }): boolean => {
      if (previewBase) return false;
      const currentSessions = sessionsRef.current;
      const dateKey = snapshotRef.current.dateKey;
      const blocks = todayStudyBlocksRef.current;
      const unlockedSubjects = getCompletedFixedSubjects(dateKey, blocks, currentSessions);
      if (!unlockedSubjects.includes(entry.subject)) return false;

      const matchedFixed = blocks.find((b) => b.subject === entry.subject);
      const safeMinutes = Number.isFinite(entry.minutes) ? Math.round(entry.minutes) : 0;
      const clampedMinutes = Math.max(1, Math.min(720, safeMinutes));
      const nowIso = new Date().toISOString();
      const customId = makeId('custom') as `custom_${string}`;
      const persistedBlockId =
        entry.parentBlockId ??
        (matchedFixed ? toParentBlockId(matchedFixed.id as StudySessionRecord['blockId']) : 'primary');

      // Pause any currently active session
      const pausedOthers: StudySessionRecord[] = [];
      const pausedList = currentSessions.map((s) => {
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
      commitSessions(nextList, true);
      setSelectedBlockId(customId);

      // Close any active intervals and open a fresh tracked interval for this custom timer
      const closedIvs: TimerInterval[] = [];
      const newIntervalId = makeId('iv');
      const newInterval: TimerInterval = {
        id: newIntervalId,
        dateKey,
        subject: entry.subject,
        blockId: persistedBlockId,
        startAt: nowIso,
        endAt: nowIso,
        durationSeconds: 0,
        isActive: true,
        syncStatus: 'local',
      };
      activeIntervalIdRef.current = newIntervalId;
      const nextIntervals = [
        newInterval,
        ...intervalsRef.current.map((iv) => {
          if (!iv.isActive) return iv;
          const closed: TimerInterval = { ...iv, isActive: false, endAt: nowIso };
          closedIvs.push(closed);
          return closed;
        }),
      ];
      commitIntervals(nextIntervals, true);

      if (cloudUserRef.current) {
        const uid = cloudUserRef.current.id;
        pushSession(uid, target).catch(() => {});
        pausedOthers.forEach((p) => pushSession(uid, p).catch(() => {}));
        pushInterval(uid, newInterval).catch(() => {});
        closedIvs.forEach((iv) => pushInterval(uid, iv).catch(() => {}));
      }
      return true;
    },
    [previewBase, commitSessions, commitIntervals]
  );

  const pauseBlock = useCallback(
    (block?: SubjectBlock) => {
      if (previewBase) return;
      const currentSessions = sessionsRef.current;
      const target = block
        ? currentSessions.find((s) => matchesBlock(s, block)) ?? null
        : currentSessions.find((s) => s.status === 'active' && !isManualSession(s)) ?? null;
      if (!target || target.status !== 'active') return;
      const nowIso = new Date().toISOString();
      const updated: StudySessionRecord = {
        ...target,
        status: 'paused',
        lastUpdatedAt: nowIso,
      };
      const next = currentSessions.map((s) => (s.id === target.id ? updated : s));
      commitSessions(next, true);

      activeIntervalIdRef.current = null;
      const closedIvs: TimerInterval[] = [];
      const nextIntervals = intervalsRef.current.map((iv) => {
        if (!iv.isActive) return iv;
        const closed: TimerInterval = { ...iv, isActive: false, endAt: nowIso };
        closedIvs.push(closed);
        return closed;
      });
      commitIntervals(nextIntervals, true);

      if (cloudUserRef.current) {
        const uid = cloudUserRef.current.id;
        pushSession(uid, updated).catch(() => {});
        closedIvs.forEach((iv) => pushInterval(uid, iv).catch(() => {}));
      }
    },
    [previewBase, commitSessions, commitIntervals]
  );

  const addManualSession = useCallback(
    (entry: {
      dateKey: string;
      subject: SubjectCode;
      minutes: number;
      blockId: StudySessionRecord['blockId'];
    }) => {
      if (!isValidDateKey(entry.dateKey)) return;
      if (!Number.isFinite(entry.minutes)) return;
      const mins = Math.round(entry.minutes);
      if (mins < 1 || mins > 600) return;

      const nowIso = new Date().toISOString();
      const record: StudySessionRecord = {
        id: makeId('manual'),
        dateKey: entry.dateKey,
        blockId: entry.blockId,
        subject: entry.subject,
        plannedMinutes: mins,
        focusedSeconds: mins * 60,
        missedSeconds: 0,
        cyclesCompleted: Math.floor(mins / 50),
        checkedInAt: nowIso,
        lastUpdatedAt: nowIso,
        completed: true,
        status: 'completed',
        syncStatus: 'local',
      };

      let nextList = [record, ...sessionsRef.current];
      const closedIvs: TimerInterval[] = [];
      let completedFixed: StudySessionRecord | null = null;

      // Auto-complete active fixed session if combined manual + live seconds now meet its target
      const manualTotal = getManualSecondsFor(nextList, entry.dateKey, entry.subject);
      nextList = nextList.map((s) => {
        if (
          s.status === 'active' &&
          !isManualSession(s) &&
          !isCustomSession(s) &&
          s.dateKey === entry.dateKey &&
          s.subject === entry.subject &&
          s.plannedMinutes * 60 > 0 &&
          s.focusedSeconds + manualTotal >= s.plannedMinutes * 60
        ) {
          completedFixed = {
            ...s,
            completed: true,
            status: 'completed',
            lastUpdatedAt: nowIso,
          };
          return completedFixed;
        }
        return s;
      });

      commitSessions(nextList, true);

      if (completedFixed) {
        activeIntervalIdRef.current = null;
        const nextIntervals = intervalsRef.current.map((iv) => {
          if (!iv.isActive) return iv;
          const closed: TimerInterval = { ...iv, isActive: false, endAt: nowIso };
          closedIvs.push(closed);
          return closed;
        });
        commitIntervals(nextIntervals, true);
      }

      if (cloudUserRef.current) {
        const uid = cloudUserRef.current.id;
        pushSession(uid, record).catch(() => {});
        if (completedFixed) pushSession(uid, completedFixed).catch(() => {});
        closedIvs.forEach((iv) => pushInterval(uid, iv).catch(() => {}));
      }
    },
    [commitSessions, commitIntervals]
  );

  const setExamDayOffset = useCallback(
    (dateKey: string, startMinutes: number, durationMinutes: number) => {
      if (!isValidDateKey(dateKey) || !Number.isFinite(durationMinutes)) return;
      const nowIso = new Date().toISOString();
      const offset = {
        recoveryStartMinutes: Number.isFinite(startMinutes) ? startMinutes : 900,
        recoveryDurationMinutes: durationMinutes,
        updatedAt: nowIso,
      };
      const next: ExamOffsetMap = {
        ...examOffsetsRef.current,
        [dateKey]: offset,
      };
      examOffsetsRef.current = next;
      setExamOffsets(next);
      dataAdapter.saveExamOffsets(next);

      // Reconcile matching recovery session's plannedMinutes/completed state cleanly (never truncating focusedSeconds)
      const currentSessions = sessionsRef.current;
      const manualSecBySubj = (subject: SubjectCode) =>
        getManualSecondsFor(currentSessions, dateKey, subject);
      let touched: StudySessionRecord | null = null;
      const updatedSessions = currentSessions.map((s) => {
        if (s.dateKey !== dateKey || s.blockId !== 'recovery' || isManualSession(s) || isCustomSession(s)) {
          return s;
        }
        const totalSec = s.focusedSeconds + manualSecBySubj(s.subject);
        const nowDone = totalSec >= durationMinutes * 60;
        const nextStatus: StudySessionRecord['status'] = nowDone
          ? 'completed'
          : s.status === 'completed'
            ? 'paused'
            : s.status;
        touched = {
          ...s,
          plannedMinutes: durationMinutes,
          completed: nowDone,
          status: nextStatus,
          lastUpdatedAt: nowIso,
        };
        return touched;
      });
      if (touched) {
        commitSessions(updatedSessions, true);
        if ((touched as StudySessionRecord).status === 'completed' && activeIntervalIdRef.current) {
          const nextIntervals = intervalsRef.current.map((iv) =>
            iv.id === activeIntervalIdRef.current ? { ...iv, isActive: false, endAt: nowIso } : iv
          );
          activeIntervalIdRef.current = null;
          commitIntervals(nextIntervals, true);
        }
      }

      if (cloudUserRef.current) {
        const uid = cloudUserRef.current.id;
        pushExamOffset(uid, dateKey, offset).catch(() => {});
        if (touched) pushSession(uid, touched).catch(() => {});
      }
    },
    [commitSessions, commitIntervals]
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
    const nextSettings = dataAdapter.getSettings();
    const { list: nextSessions } = reconcileOrphanedSessions(dataAdapter.getSessions());
    const { list: nextIntervals } = reconcileOrphanedIntervals(dataAdapter.getIntervals());
    const nextOffsets = dataAdapter.getExamOffsets();
    settingsRef.current = nextSettings;
    examOffsetsRef.current = nextOffsets;
    setSettings(nextSettings);
    commitSessions(nextSessions, true);
    commitIntervals(nextIntervals, true);
    setExamOffsets(nextOffsets);
  }, [commitSessions, commitIntervals]);

  const resetAllData = useCallback(() => {
    syncGenRef.current += 1;
    activeIntervalIdRef.current = null;
    dataAdapter.clearAll();
    const nextSettings = dataAdapter.getSettings();
    settingsRef.current = nextSettings;
    examOffsetsRef.current = {};
    setSettings(nextSettings);
    commitSessions([], false);
    commitIntervals([], false);
    setExamOffsets({});
    setSelectedBlockId(null);
  }, [commitSessions, commitIntervals]);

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
    completedFixedSubjects,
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

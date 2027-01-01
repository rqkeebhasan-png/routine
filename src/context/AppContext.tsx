import { AppwriteException } from 'appwrite';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { SUBJECTS } from '../data/studyPlan';
import {
  advanceActiveSession,
  computeClockSnapshot,
  getCompletedFixedSubjects,
  getRhythmCycleState,
  isValidDateKey,
  resolveDailySchedule,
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
    .reduce((acc, s) => acc + (Number.isFinite(s.focusedSeconds) ? Math.max(0, s.focusedSeconds) : 0), 0);
}

function isMatchingActiveInterval(iv: TimerInterval, s: StudySessionRecord): boolean {
  return (
    iv.isActive &&
    iv.dateKey === s.dateKey &&
    iv.subject === s.subject &&
    iv.blockId === s.blockId
  );
}

function clampCloseEndAt(iv: TimerInterval, candidateMs: number): string {
  const startMs = Date.parse(iv.startAt);
  const safeMs = Number.isFinite(startMs) ? Math.max(startMs, candidateMs) : candidateMs;
  return new Date(safeMs).toISOString();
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
  // Keep status: 'active' on boot so wall-clock catch-up credits background/screen-off/WebView-restart time!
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

  // Synchronous refs to eliminate stale-closure lost updates between tick, actions, and sync
  const sessionsRef = useRef<StudySessionRecord[]>(sessions);
  const intervalsRef = useRef<TimerInterval[]>(intervals);
  const settingsRef = useRef<AppSettings>(settings);
  const examOffsetsRef = useRef<ExamOffsetMap>(examOffsets);
  const activeIntervalIdRef = useRef<string | null>(null);
  const authGenRef = useRef<number>(0);
  const syncGenRef = useRef<number>(0);
  const dirtyGenRef = useRef<number>(0);
  const syncInFlightRef = useRef<boolean>(false);
  const syncQueuedRef = useRef<boolean>(false);
  const pendingSyncRef = useRef<boolean>(false);
  const retryHaltedRef = useRef<boolean>(false);
  const retryCountRef = useRef<number>(0);
  const nextRetryAtRef = useRef<number>(0);
  const lastSyncAttemptRef = useRef<number>(0);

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
      .sort((a, b) => (Date.parse(a.checkedInAt) || 0) - (Date.parse(b.checkedInAt) || 0));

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

  // Live wall-clock anchored timer progression (survives backgrounding, screen off, & WebView kill)
  const runningRef = useRef(runningSession);
  runningRef.current = runningSession;
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const todayStudyBlocksRef = useRef(todayStudyBlocks);
  todayStudyBlocksRef.current = todayStudyBlocks;
  const previewBaseRef = useRef(previewBase);
  previewBaseRef.current = previewBase;

  const trackPush = useCallback((promise: Promise<unknown>) => {
    const gen = syncGenRef.current;
    const uid = cloudUserRef.current?.id;
    dirtyGenRef.current += 1;
    promise
      .then(() => {
        if (syncGenRef.current !== gen || cloudUserRef.current?.id !== uid) return;
        if (!pendingSyncRef.current) {
          setCloudLastSyncedAt(new Date().toISOString());
        }
      })
      .catch((err) => {
        if (syncGenRef.current !== gen || cloudUserRef.current?.id !== uid) return;
        pendingSyncRef.current = true;
        dirtyGenRef.current += 1;
        if (err instanceof AppwriteException && (err.code === 401 || err.code === 403)) {
          retryHaltedRef.current = true;
        }
        const backoffSec = Math.min(300, 15 * Math.pow(2, retryCountRef.current));
        retryCountRef.current += 1;
        nextRetryAtRef.current = Date.now() + backoffSec * 1000;
        setCloudSyncState('error');
        setCloudError(err instanceof Error ? err.message : 'Sync pending — will retry');
      });
  }, []);

  /**
   * Advances all active sessions using REAL wall-clock elapsed time (`Date.now() - lastUpdatedAt`).
   * Safe to call on every 1s tick, visibilitychange/resume (offline/guest), post-sync pull, pause, and start.
   */
  const catchUpActiveTimer = useCallback(
    (
      forceNowMs?: number,
      opts?: { skipPush?: boolean; suppressRhythmChime?: boolean }
    ): { didJump: boolean; reachedEnd: boolean; didRollOver: boolean } => {
      if (previewBaseRef.current) {
        return { didJump: false, reachedEnd: false, didRollOver: false };
      }

      const currentSessions = sessionsRef.current;
      const activeList = currentSessions.filter((s) => s.status === 'active' && !isManualSession(s));
      if (activeList.length === 0) {
        return { didJump: false, reachedEnd: false, didRollOver: false };
      }

      const nowMs = forceNowMs ?? Date.now();
      const tz = settingsRef.current.timezoneLock;
      const currentIntervals = intervalsRef.current;

      const updatedSessionsMap = new Map<string, StudySessionRecord>();
      const updatedIntervalsMap = new Map<string, TimerInterval>();
      let anyDidJump = false;
      let anyReachedEnd = false;
      let anyDidRollOver = false;
      let chimeCompletionSubject: { subject: SubjectCode; plannedMinutes: number } | null = null;
      let chimeRhythm: { subject: SubjectCode; kind: 'focus' | 'break' } | null = null;

      for (const current of activeList) {
        const manualSec = isCustomSession(current)
          ? 0
          : getManualSecondsFor(currentSessions, current.dateKey, current.subject);

        // Find the matching active interval (restore tracked ID after reload/WebView restart)
        let targetIv: TimerInterval | null = null;
        if (activeIntervalIdRef.current) {
          const candidate = currentIntervals.find(
            (iv) => iv.id === activeIntervalIdRef.current && isMatchingActiveInterval(iv, current)
          );
          if (candidate) targetIv = candidate;
        }
        if (!targetIv) {
          let bestStart = -1;
          for (const iv of currentIntervals) {
            if (isMatchingActiveInterval(iv, current) && !updatedIntervalsMap.has(iv.id)) {
              const st = Date.parse(iv.startAt) || 0;
              if (st >= bestStart) {
                bestStart = st;
                targetIv = iv;
              }
            }
          }
          if (targetIv && activeList.length === 1) {
            activeIntervalIdRef.current = targetIv.id;
          }
        }

        const result = advanceActiveSession({
          session: current,
          interval: targetIv,
          nowMs,
          timezoneLock: tz,
          manualSeconds: manualSec,
        });
        if (!result) continue;

        const {
          updatedSession,
          updatedInterval,
          creditedSeconds,
          reachedEnd,
          didRollOver,
          prevTotalSeconds,
          nextTotalSeconds,
        } = result;

        updatedSessionsMap.set(current.id, updatedSession);
        if (updatedInterval) {
          updatedIntervalsMap.set(updatedInterval.id, updatedInterval);
        }

        const didJump = creditedSeconds >= 5;
        if (didJump) anyDidJump = true;
        if (reachedEnd) anyReachedEnd = true;
        if (didRollOver) anyDidRollOver = true;

        if (didRollOver || reachedEnd) {
          const closeMs = Date.parse(updatedSession.lastUpdatedAt) || nowMs;
          for (const iv of currentIntervals) {
            if (
              isMatchingActiveInterval(iv, current) &&
              (!updatedInterval || iv.id !== updatedInterval.id) &&
              !updatedIntervalsMap.has(iv.id)
            ) {
              const closed: TimerInterval = {
                ...iv,
                isActive: false,
                endAt: clampCloseEndAt(iv, closeMs),
              };
              updatedIntervalsMap.set(closed.id, closed);
            }
          }
          if (targetIv && activeIntervalIdRef.current === targetIv.id) {
            activeIntervalIdRef.current = null;
          }
        }

        if (reachedEnd) {
          chimeCompletionSubject = {
            subject: current.subject,
            plannedMinutes: current.plannedMinutes,
          };
        } else if (!didRollOver && !didJump && !opts?.suppressRhythmChime && creditedSeconds > 0) {
          const prevPhase = getRhythmCycleState(prevTotalSeconds).kind;
          const nextPhase = getRhythmCycleState(nextTotalSeconds).kind;
          if (prevPhase !== nextPhase) {
            chimeRhythm = { subject: current.subject, kind: nextPhase };
          }
        }
      }

      if (updatedSessionsMap.size === 0) {
        return { didJump: false, reachedEnd: false, didRollOver: false };
      }

      const nextList = currentSessions.map((s) => updatedSessionsMap.get(s.id) ?? s);
      const nextIntervals =
        updatedIntervalsMap.size > 0
          ? currentIntervals.map((iv) => updatedIntervalsMap.get(iv.id) ?? iv)
          : currentIntervals;

      const anyPersistMark = Array.from(updatedSessionsMap.values()).some(
        (s) => s.focusedSeconds % 10 === 0
      );
      const shouldPersist = anyReachedEnd || anyDidRollOver || anyDidJump || anyPersistMark;

      // Commit state and localStorage FIRST so audio/notification errors can never hang the timer
      commitSessions(nextList, shouldPersist);
      if (updatedIntervalsMap.size > 0) {
        commitIntervals(nextIntervals, shouldPersist);
      }

      const anyPushMark = Array.from(updatedSessionsMap.values()).some(
        (s) => s.focusedSeconds % 30 === 0
      );
      if (
        !opts?.skipPush &&
        cloudUserRef.current &&
        !retryHaltedRef.current &&
        (anyReachedEnd || anyDidRollOver || anyDidJump || anyPushMark)
      ) {
        const uid = cloudUserRef.current.id;
        updatedSessionsMap.forEach((s) => trackPush(pushSession(uid, s)));
        updatedIntervalsMap.forEach((iv) => trackPush(pushInterval(uid, iv)));
      }

      const st = settingsRef.current;
      if (chimeCompletionSubject) {
        if (st.soundEnabled) playChime(st.chimeStyle, st.soundVolume);
        if (st.notificationsEnabled) {
          showBrowserNotification(
            st.language === 'bn' ? 'ব্লক সম্পন্ন হয়েছে!' : 'Subject Block Complete!',
            `${st.language === 'bn' ? SUBJECTS[chimeCompletionSubject.subject].nameBn : SUBJECTS[chimeCompletionSubject.subject].nameEn} — ${chimeCompletionSubject.plannedMinutes}m`
          );
        }
      } else if (chimeRhythm) {
        if (st.soundEnabled) playChime(st.chimeStyle, st.soundVolume);
        if (st.notificationsEnabled) {
          showBrowserNotification(
            chimeRhythm.kind === 'break'
              ? st.language === 'bn'
                ? '১০ মিনিট বিরতি (৫০/১০)'
                : '10-Minute Break (50/10)'
              : st.language === 'bn'
                ? 'আবার ফোকাস শুরু'
                : 'Back to Focus',
            SUBJECTS[chimeRhythm.subject].nameEn
          );
        }
      }

      return { didJump: anyDidJump, reachedEnd: anyReachedEnd, didRollOver: anyDidRollOver };
    },
    [commitSessions, commitIntervals, trackPush]
  );

  // Immediately catch up on mount (when offline/guest) and every 1s
  useEffect(() => {
    if (previewBase) return;
    if (!cloudUserRef.current || !navigator.onLine) {
      catchUpActiveTimer(undefined, { suppressRhythmChime: true });
    }
    const id = window.setInterval(() => {
      catchUpActiveTimer();
    }, 1000);
    return () => window.clearInterval(id);
  }, [previewBase, catchUpActiveTimer]);

  // Appwrite full sync: PULL FIRST before wall-clock catch-up so stale waking devices never resurrect paused timers
  const runFullSync = useCallback(
    async (user: CloudUser) => {
      if (syncInFlightRef.current) {
        syncQueuedRef.current = true;
        return;
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        pendingSyncRef.current = true;
        return;
      }
      syncInFlightRef.current = true;
      lastSyncAttemptRef.current = Date.now();
      const gen = ++syncGenRef.current;
      const startDirtyGen = dirtyGenRef.current;
      setCloudSyncState('syncing');
      setCloudError(null);
      let hadError = false;
      try {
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

        // Reset retry backoff cleanly only if no new mutations/errors arrived mid-sync
        retryCountRef.current = 0;
        retryHaltedRef.current = false;
        nextRetryAtRef.current = 0;
        if (dirtyGenRef.current === startDirtyGen) {
          pendingSyncRef.current = false;
          setCloudLastSyncedAt(merged.syncedAt);
          setCloudSyncState('synced');
        } else {
          pendingSyncRef.current = true;
          setCloudLastSyncedAt(merged.syncedAt);
          setCloudSyncState('synced');
        }

        // NOW catch up any session that is genuinely still active after reconciling remote pause state
        catchUpActiveTimer(undefined, { suppressRhythmChime: true });
      } catch (err) {
        hadError = true;
        if (syncGenRef.current === gen && cloudUserRef.current?.id === user.id) {
          pendingSyncRef.current = true;
          if (err instanceof AppwriteException && (err.code === 401 || err.code === 403)) {
            retryHaltedRef.current = true;
          } else {
            const backoffSec = Math.min(300, 15 * Math.pow(2, retryCountRef.current));
            retryCountRef.current += 1;
            nextRetryAtRef.current = Date.now() + backoffSec * 1000;
          }
          setCloudSyncState('error');
          setCloudError(err instanceof Error ? err.message : 'Cloud sync failed');
        }
      } finally {
        syncInFlightRef.current = false;
        const shouldFollowUp = syncQueuedRef.current;
        syncQueuedRef.current = false;
        // Never auto-recurse immediately after an error (wait for exponential backoff timer)
        if (shouldFollowUp && !hadError && cloudUserRef.current && !retryHaltedRef.current) {
          runFullSync(cloudUserRef.current);
        }
      }
    },
    [commitSessions, commitIntervals, catchUpActiveTimer]
  );

  // Silent session restore guarded by authGenRef (never overwrites manual signIn/signOut)
  useEffect(() => {
    let active = true;
    const myAuthGen = authGenRef.current;
    getCurrentCloudUser().then((user) => {
      if (!active || authGenRef.current !== myAuthGen) return;
      if (!user) {
        // Offline or logged out: still catch up any locally active timer immediately
        catchUpActiveTimer(undefined, { skipPush: true, suppressRhythmChime: true });
        return;
      }
      cloudUserRef.current = user;
      setCloudUser(user);
      runFullSync(user);
    });
    return () => {
      active = false;
    };
  }, [runFullSync, catchUpActiveTimer]);

  // Auto-sync on reconnect, app resume, focus, and periodic interval with exponential backoff
  useEffect(() => {
    const syncIfEligible = (force = false) => {
      const user = cloudUserRef.current;
      if (!user) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (retryHaltedRef.current && !force) return;
      const now = Date.now();
      const elapsed = now - lastSyncAttemptRef.current;
      // Minimum 3s dedup cooldown across back-to-back visibilitychange/focus/pageshow
      if (!force && elapsed < 3_000) return;
      if (!force && !pendingSyncRef.current && elapsed < 10_000) return;
      if (!force && pendingSyncRef.current && now < nextRetryAtRef.current) return;
      runFullSync(user);
    };

    const onOnline = () => {
      retryHaltedRef.current = false;
      nextRetryAtRef.current = 0;
      syncIfEligible(true);
    };
    const onResume = () => {
      if (cloudUserRef.current && navigator.onLine && !retryHaltedRef.current) {
        syncIfEligible(false);
      } else {
        catchUpActiveTimer(undefined, { skipPush: true, suppressRhythmChime: true });
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (cloudUserRef.current && navigator.onLine && !retryHaltedRef.current) {
          syncIfEligible(false);
        } else {
          catchUpActiveTimer(undefined, { skipPush: true, suppressRhythmChime: true });
        }
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('focus', onResume);
    window.addEventListener('pageshow', onResume);
    document.addEventListener('visibilitychange', onVisibility);

    // Periodic check every 15s (respects exponential backoff on errors, normal sync every 60s)
    const retryTimer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const user = cloudUserRef.current;
      if (!user || retryHaltedRef.current) return;
      const now = Date.now();
      const elapsed = now - lastSyncAttemptRef.current;
      if (pendingSyncRef.current) {
        if (now >= nextRetryAtRef.current) runFullSync(user);
      } else if (elapsed >= 60_000) {
        runFullSync(user);
      }
    }, 15_000);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('focus', onResume);
      window.removeEventListener('pageshow', onResume);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(retryTimer);
    };
  }, [runFullSync, catchUpActiveTimer]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      authGenRef.current += 1;
      retryHaltedRef.current = false;
      retryCountRef.current = 0;
      nextRetryAtRef.current = 0;
      const user = await signInWithEmail(email, password);
      cloudUserRef.current = user;
      setCloudUser(user);
      await runFullSync(user);
    },
    [runFullSync]
  );

  const signUp = useCallback(
    async (name: string, email: string, password: string) => {
      authGenRef.current += 1;
      retryHaltedRef.current = false;
      retryCountRef.current = 0;
      nextRetryAtRef.current = 0;
      const user = await signUpWithEmail(name, email, password);
      cloudUserRef.current = user;
      setCloudUser(user);
      await runFullSync(user);
    },
    [runFullSync]
  );

  const signOut = useCallback(async () => {
    authGenRef.current += 1;
    syncGenRef.current += 1;
    syncQueuedRef.current = false;
    pendingSyncRef.current = false;
    retryHaltedRef.current = false;
    retryCountRef.current = 0;
    nextRetryAtRef.current = 0;
    cloudUserRef.current = null;
    await signOutCloudUser();
    setCloudUser(null);
    setCloudSyncState('local');
    setCloudLastSyncedAt(null);
    setCloudError(null);
  }, []);

  const syncNow = useCallback(async () => {
    if (!cloudUserRef.current) return;
    retryHaltedRef.current = false;
    retryCountRef.current = 0;
    nextRetryAtRef.current = 0;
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
        trackPush(pushSettings(cloudUserRef.current.id, next));
      }
      return next;
    });
  }, [trackPush]);

  const selectBlock = useCallback((blockId: SubjectBlock['id']) => {
    setSelectedBlockId(blockId);
  }, []);

  // Start / Resume a continuous dynamic subject block or custom timer (auto-pauses any other active session!)
  const startBlock = useCallback(
    (block: SubjectBlock) => {
      if (previewBase) return; // Don't write fake sessions while previewing dates
      if (block.kind !== 'study') return;
      if (block.dateKey !== snapshotRef.current.dateKey) return;

      catchUpActiveTimer();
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
        trackPush(pushSession(uid, target));
        pausedOthers.forEach((p) => trackPush(pushSession(uid, p)));
        trackPush(pushInterval(uid, newInterval));
        closedIvs.forEach((iv) => trackPush(pushInterval(uid, iv)));
      }
    },
    [previewBase, commitSessions, commitIntervals, catchUpActiveTimer, trackPush]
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
      catchUpActiveTimer();
      const currentSessions = sessionsRef.current;
      const dateKey = snapshotRef.current.dateKey;
      const blocks = todayStudyBlocksRef.current;
      const unlockedSubjects = getCompletedFixedSubjects(dateKey, blocks, currentSessions);
      if (!unlockedSubjects.includes(entry.subject)) return false;

      const matchedFixed = blocks.find((b) => b.subject === entry.subject);
      if (!Number.isFinite(entry.minutes)) return false;
      const rounded = Math.round(entry.minutes);
      if (rounded < 1 || rounded > 720) return false;
      const clampedMinutes = rounded;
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
        trackPush(pushSession(uid, target));
        pausedOthers.forEach((p) => trackPush(pushSession(uid, p)));
        trackPush(pushInterval(uid, newInterval));
        closedIvs.forEach((iv) => trackPush(pushInterval(uid, iv)));
      }
      return true;
    },
    [previewBase, commitSessions, commitIntervals, catchUpActiveTimer, trackPush]
  );

  const pauseBlock = useCallback(
    (block?: SubjectBlock) => {
      if (previewBase) return;
      catchUpActiveTimer();
      const currentSessions = sessionsRef.current;
      const target = block
        ? currentSessions.find((s) => matchesBlock(s, block)) ?? null
        : currentSessions.find((s) => s.status === 'active' && !isManualSession(s)) ?? null;
      if (!target || target.status !== 'active') return;
      const nowMs = Date.now();
      const updated: StudySessionRecord = {
        ...target,
        status: 'paused',
        lastUpdatedAt: new Date(Math.max(nowMs, Date.parse(target.lastUpdatedAt) || nowMs)).toISOString(),
      };
      const next = currentSessions.map((s) => (s.id === target.id ? updated : s));
      commitSessions(next, true);

      const closedIvs: TimerInterval[] = [];
      const nextIntervals = intervalsRef.current.map((iv) => {
        if (!isMatchingActiveInterval(iv, target)) return iv;
        if (activeIntervalIdRef.current === iv.id) activeIntervalIdRef.current = null;
        const closed: TimerInterval = {
          ...iv,
          isActive: false,
          endAt: clampCloseEndAt(iv, Date.parse(updated.lastUpdatedAt) || nowMs),
        };
        closedIvs.push(closed);
        return closed;
      });
      commitIntervals(nextIntervals, true);

      if (cloudUserRef.current) {
        const uid = cloudUserRef.current.id;
        trackPush(pushSession(uid, updated));
        closedIvs.forEach((iv) => trackPush(pushInterval(uid, iv)));
      }
    },
    [previewBase, commitSessions, commitIntervals, catchUpActiveTimer, trackPush]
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

      catchUpActiveTimer();
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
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
      const completedFixedList: StudySessionRecord[] = [];

      // Auto-complete active fixed session(s) if combined manual + live seconds now meet target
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
          const done: StudySessionRecord = {
            ...s,
            completed: true,
            status: 'completed',
            lastUpdatedAt: nowIso,
          };
          completedFixedList.push(done);
          return done;
        }
        return s;
      });

      commitSessions(nextList, true);

      if (completedFixedList.length > 0) {
        const nextIntervals = intervalsRef.current.map((iv) => {
          const owner = completedFixedList.find((s) => isMatchingActiveInterval(iv, s));
          if (!owner) return iv;
          if (activeIntervalIdRef.current === iv.id) activeIntervalIdRef.current = null;
          const closed: TimerInterval = {
            ...iv,
            isActive: false,
            endAt: clampCloseEndAt(iv, nowMs),
          };
          closedIvs.push(closed);
          return closed;
        });
        commitIntervals(nextIntervals, true);
      }

      if (cloudUserRef.current) {
        const uid = cloudUserRef.current.id;
        trackPush(pushSession(uid, record));
        completedFixedList.forEach((s) => trackPush(pushSession(uid, s)));
        closedIvs.forEach((iv) => trackPush(pushInterval(uid, iv)));
      }
    },
    [commitSessions, commitIntervals, catchUpActiveTimer, trackPush]
  );

  const setExamDayOffset = useCallback(
    (dateKey: string, startMinutes: number, durationMinutes: number) => {
      if (previewBase) return;
      if (!isValidDateKey(dateKey) || !Number.isFinite(durationMinutes)) return;
      const clampedDuration = Math.max(240, Math.min(300, Math.round(durationMinutes)));
      const clampedStart = Number.isFinite(startMinutes)
        ? Math.max(0, Math.min(1439, Math.round(startMinutes)))
        : 900;

      catchUpActiveTimer();
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const offset = {
        recoveryStartMinutes: clampedStart,
        recoveryDurationMinutes: clampedDuration,
        updatedAt: nowIso,
      };
      const next: ExamOffsetMap = {
        ...examOffsetsRef.current,
        [dateKey]: offset,
      };
      examOffsetsRef.current = next;
      setExamOffsets(next);
      dataAdapter.saveExamOffsets(next);

      // Reconcile matching recovery session(s) cleanly (never truncating focusedSeconds)
      const currentSessions = sessionsRef.current;
      const touchedList: StudySessionRecord[] = [];
      const newlyCompletedRecovery: StudySessionRecord[] = [];
      let updatedSessions = currentSessions.map((s) => {
        if (s.dateKey !== dateKey || s.blockId !== 'recovery' || isManualSession(s) || isCustomSession(s)) {
          return s;
        }
        const totalSec = s.focusedSeconds + getManualSecondsFor(currentSessions, dateKey, s.subject);
        const nowDone = totalSec >= clampedDuration * 60;
        const nextStatus: StudySessionRecord['status'] = nowDone
          ? 'completed'
          : s.status === 'completed'
            ? 'paused'
            : s.status;
        const updated: StudySessionRecord = {
          ...s,
          plannedMinutes: clampedDuration,
          completed: nowDone,
          status: nextStatus,
          lastUpdatedAt: nowIso,
        };
        touchedList.push(updated);
        if (nowDone && s.status !== 'completed') {
          newlyCompletedRecovery.push(updated);
        }
        return updated;
      });

      // If expanding re-locked a recovery subject, pause any active custom timer for that subject
      const relockedSubjects = new Set(
        touchedList.filter((s) => !s.completed).map((s) => s.subject)
      );
      const pausedCustomList: StudySessionRecord[] = [];
      if (relockedSubjects.size > 0) {
        updatedSessions = updatedSessions.map((s) => {
          if (
            s.dateKey === dateKey &&
            isCustomSession(s) &&
            s.status === 'active' &&
            relockedSubjects.has(s.subject)
          ) {
            const paused: StudySessionRecord = { ...s, status: 'paused', lastUpdatedAt: nowIso };
            pausedCustomList.push(paused);
            return paused;
          }
          return s;
        });
      }

      const closedIvs: TimerInterval[] = [];
      if (touchedList.length > 0 || pausedCustomList.length > 0) {
        commitSessions(updatedSessions, true);
        const sessionsToCloseIvs = [...newlyCompletedRecovery, ...pausedCustomList];
        if (sessionsToCloseIvs.length > 0) {
          const nextIntervals = intervalsRef.current.map((iv) => {
            const owner = sessionsToCloseIvs.find((s) => isMatchingActiveInterval(iv, s));
            if (!owner) return iv;
            if (activeIntervalIdRef.current === iv.id) activeIntervalIdRef.current = null;
            const closed: TimerInterval = {
              ...iv,
              isActive: false,
              endAt: clampCloseEndAt(iv, nowMs),
            };
            closedIvs.push(closed);
            return closed;
          });
          if (closedIvs.length > 0) commitIntervals(nextIntervals, true);
        }
      }

      if (cloudUserRef.current) {
        const uid = cloudUserRef.current.id;
        trackPush(pushExamOffset(uid, dateKey, offset));
        touchedList.forEach((s) => trackPush(pushSession(uid, s)));
        pausedCustomList.forEach((s) => trackPush(pushSession(uid, s)));
        closedIvs.forEach((iv) => trackPush(pushInterval(uid, iv)));
      }
    },
    [previewBase, commitSessions, commitIntervals, catchUpActiveTimer, trackPush]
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
    activeIntervalIdRef.current = null;
    dirtyGenRef.current += 1;
    pendingSyncRef.current = true;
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
    if (cloudUserRef.current && navigator.onLine) {
      runFullSync(cloudUserRef.current);
    }
  }, [commitSessions, commitIntervals, runFullSync]);

  const resetAllData = useCallback(() => {
    // Disconnect cloud sync on local wipe so cloud rows do not resurrect 15s later
    authGenRef.current += 1;
    syncGenRef.current += 1;
    syncQueuedRef.current = false;
    pendingSyncRef.current = false;
    retryHaltedRef.current = false;
    retryCountRef.current = 0;
    nextRetryAtRef.current = 0;
    activeIntervalIdRef.current = null;
    if (cloudUserRef.current) {
      cloudUserRef.current = null;
      signOutCloudUser().catch(() => {});
      setCloudUser(null);
      setCloudSyncState('local');
      setCloudLastSyncedAt(null);
      setCloudError(null);
    }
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

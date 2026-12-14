import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Lock, RefreshCw, Unlock, WifiOff, X } from 'lucide-react';
import { AboutPage } from './components/AboutPage';
import { AdminAnnouncement, AnnouncementModal } from './components/AnnouncementModal';
import { AnswerSheetGenerator } from './components/AnswerSheetGenerator';
import { BackupSafetyModal } from './components/BackupSafetyModal';
import { ClassesView } from './components/ClassesView';
import { DocxReportModal } from './components/DocxReportModal';
import { DownloadsHubModal } from './components/DownloadsHubModal';
import { EcrSyncModal } from './components/EcrSyncModal';
import { EndOfYearBackupModal } from './components/EndOfYearBackupModal';
import { FullScreenScanner } from './components/FullScreenScanner';
import { HeaderNav } from './components/HeaderNav';
import { HomeDashboard } from './components/HomeDashboard';
import { InstallWalkthroughModal } from './components/InstallWalkthroughModal';
import { LoginPage, PublicUser } from './components/LoginPage';
import { MobileReportsView } from './components/MobileReportsView';
import { MyAccount } from './components/MyAccount';
import { NewQuizModal, QuizList } from './components/QuizList';
import { NotificationPermissionModal } from './components/NotificationPermissionModal';
import { QuizMenu } from './components/QuizMenu';
import { SplashScreen } from './components/SplashScreen';
import { initBackgroundTurnstile } from './utils/turnstile';
import { isSuperAdminRole } from './config/accounts';
import { StudentOnlineLinksModal } from './components/StudentOnlineLinksModal';
import { StudentOnlineSheet } from './components/StudentOnlineSheet';
import { mergeStudentRecords, SAMPLE_STUDENT_ROSTER, StudentRoster } from './components/StudentRoster';
import { createEmptyAnswerKey } from './components/AnswerKeyEditor';
import {
  AnswerKey,
  ASSESSMENT_TYPE_LABELS,
  AssessmentType,
  EcrSectionLink,
  LockedStudentSession,
  NavTab,
  Quiz,
  QuestionCount,
  SavedScanResult,
  SheetMetadata,
  StudentRecord,
} from './types';
import {
  enqueuePendingItem,
  flushPendingQueue,
  loadCachedWorkspace,
  loadPendingQueue,
  saveCachedWorkspace,
} from './utils/offlineSync';
import {
  autoSaveBackupToConnectedFolder,
  autoSaveCapturedSheetToConnectedFolder,
  autoSaveStudentsToConnectedFolder,
  deleteCapturedSheetLocal,
  hydrateCapturedSheetsLocal,
  requestPersistentStoragePermission,
  saveAllCapturedSheetsLocal,
  saveCapturedSheetLocal,
} from './utils/localSheetDb';

const STORAGE_KEY_USER = 'scanmo.currentUser.v3';

function loadSessionUser(): PublicUser | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_USER);
    return raw ? (JSON.parse(raw) as PublicUser) : null;
  } catch {
    return null;
  }
}

export function App() {
  const [showSplash, setShowSplash] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const sp = new URLSearchParams(window.location.search);
    return sp.get('studentQuiz') !== '1';
  });
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(loadSessionUser);
  const [activeTab, setActiveTab] = useState<NavTab>('home');

  // ── Multi-quiz state ──────────────────────────────────────────────
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [selectedQuiz, setSelectedQuiz] = useState<Quiz | null>(null);
  const [showNewQuizModal, setShowNewQuizModal] = useState(false);

  // ── Global camera scanner overlay ─────────────────────────────────
  const [globalScanOpen, setGlobalScanOpen] = useState(false);
  const [globalScanQuiz, setGlobalScanQuiz] = useState<Quiz | null>(null);

  // ── Shared state ──────────────────────────────────────────────────
  const [sheetMeta, setSheetMeta] = useState<SheetMetadata>({
    testTitle: 'ENG9.Term1.TE.26.27',
    subtitle: '20 Questions • Multiple Choice (A–D)',
    questionCount: 20,
  });
  const [answerKey, setAnswerKey] = useState<AnswerKey>({});
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [results, setResults] = useState<SavedScanResult[]>([]);
  const [ecrSheetUrl, setEcrSheetUrl] = useState<string>('');
  const [ecrScriptUrl, setEcrScriptUrl] = useState<string>('');
  const [ecrSectionLinks, setEcrSectionLinks] = useState<Record<string, EcrSectionLink>>({});
  const [lockedSessions, setLockedSessions] = useState<LockedStudentSession[]>([]);
  const [showUnlockModal, setShowUnlockModal] = useState(false);
  const [lockSearch, setLockSearch] = useState('');
  const [ecrModalQuiz, setEcrModalQuiz] = useState<Quiz | null>(null);
  const [docxModalQuiz, setDocxModalQuiz] = useState<Quiz | null>(null);
  const [studentLinksModalQuiz, setStudentLinksModalQuiz] = useState<Quiz | null>(null);
  const [onlineSubmitNotice, setOnlineSubmitNotice] = useState<string | null>(null);
  const knownResultIdsRef = useRef<Set<string> | null>(null);
  const [docxModalSection, setDocxModalSection] = useState<string>('ALL');
  const [downloadsHubOpen, setDownloadsHubOpen] = useState(false);
  const [downloadsInitQuiz, setDownloadsInitQuiz] = useState<string | undefined>(undefined);
  const [downloadsInitSection, setDownloadsInitSection] = useState<string>('ALL');
  const [activeAnnouncement, setActiveAnnouncement] = useState<AdminAnnouncement | null>(null);
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);
  const [eosyForceActive, setEosyForceActive] = useState(false);
  const [eosySnoozed, setEosySnoozed] = useState(false);
  const [eosyBackupCompletedYear, setEosyBackupCompletedYear] = useState<string | null>(null);
  const eosyRePromptTimerRef = useRef<number | null>(null);
  const [nextKeyPopId, setNextKeyPopId] = useState<string>('10000');
  const [showNotifPrompt, setShowNotifPrompt] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;
    if (Notification.permission !== 'default') return false;
    try {
      return localStorage.getItem('keypop.notifPromptSeen.v1') !== '1';
    } catch {
      return false;
    }
  });

  // ── Offline-first network & pending sync state ────────────────────
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [syncTotal, setSyncTotal] = useState<number>(0);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncDoneMessage, setSyncDoneMessage] = useState<string | null>(null);

  const hydratedRef = useRef(false);
  const syncingRef = useRef(false);
  const lastMutationAtRef = useRef<number>(0);
  const inFlightMutationsRef = useRef<number>(0);
  const deletedQuizIdsRef = useRef<Set<string>>(new Set());
  const deletedResultIdsRef = useRef<Set<string>>(new Set());
  const deletedStudentIdsRef = useRef<Set<string>>(new Set());

  // Persist session user
  useEffect(() => {
    try {
      if (currentUser) {
        localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(currentUser));
      } else {
        localStorage.removeItem(STORAGE_KEY_USER);
      }
    } catch {
      // ignore
    }
  }, [currentUser]);

  // Load latest active Admin Announcement every time user opens/focuses the App or Website
  const lastAnnVersionRef = useRef<string | null>(null);
  useEffect(() => {
    initBackgroundTurnstile();
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('studentQuiz') === '1') return;
    let cancelled = false;

    const loadLatestAnnouncement = async () => {
      try {
        const res = await fetch(`/api/announcements?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          announcements?: AdminAnnouncement[];
          eosyBackupReminderActive?: boolean;
        };
        if (cancelled) return;
        setEosyForceActive(Boolean(data.eosyBackupReminderActive));
        const latestActive = (data.announcements ?? []).find((a) => a.active);
        if (!latestActive) {
          lastAnnVersionRef.current = null;
          setActiveAnnouncement(null);
          return;
        }
        const versionKey = `${latestActive.id}:${latestActive.updatedAt || latestActive.createdAt}`;
        if (lastAnnVersionRef.current !== versionKey) {
          lastAnnVersionRef.current = versionKey;
          setAnnouncementDismissed(false);
        }
        setActiveAnnouncement(latestActive);
        if ('Notification' in window && Notification.permission === 'granted') {
          const lastNotified = localStorage.getItem('keypop.lastNotifiedAnnId');
          if (lastNotified !== latestActive.id) {
            localStorage.setItem('keypop.lastNotifiedAnnId', latestActive.id);
            try {
              new Notification(latestActive.title, {
                body: latestActive.body.slice(0, 140),
              });
            } catch {
              // ignore
            }
          }
        }
      } catch {
        // ignore offline
      }
    };

    void loadLatestAnnouncement();

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void loadLatestAnnouncement();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    const annPollId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadLatestAnnouncement();
      }
    }, 8000);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.clearInterval(annPollId);
    };
  }, [currentUser?.id]);

  // Refresh currentUser from server on mount, focus, and every 8s so role, school, department, and gradeLevel reflect immediately without refreshing
  useEffect(() => {
    const userId = currentUser?.id;
    if (!userId) return;
    let cancelled = false;

    const refreshCurrentUser = async () => {
      try {
        const res = await fetch(
          `/api/auth/me?userId=${encodeURIComponent(userId)}&t=${Date.now()}`,
          { cache: 'no-store' },
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { user?: PublicUser };
        const fresh = data.user;
        if (!fresh || cancelled) return;
        setCurrentUser((prev) =>
          prev &&
          prev.role === fresh.role &&
          prev.schoolId === fresh.schoolId &&
          prev.schoolName === fresh.schoolName &&
          prev.department === fresh.department &&
          prev.gradeLevel === fresh.gradeLevel &&
          prev.licenseDuration === fresh.licenseDuration &&
          prev.licenseExpiresAt === fresh.licenseExpiresAt &&
          prev.fullName === fresh.fullName
            ? prev
            : fresh,
        );
      } catch {
        // ignore network error
      }
    };

    void refreshCurrentUser();

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshCurrentUser();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    const pollId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshCurrentUser();
      }
    }, 8000);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.clearInterval(pollId);
    };
  }, [currentUser?.id]);

  // Live-sync centralized school master roster so all teachers & new signups in the same school automatically receive uploaded students
  useEffect(() => {
    const userId = currentUser?.id;
    const hasSchool = Boolean(currentUser?.schoolName || currentUser?.schoolId);
    if (!userId || !hasSchool) return;
    let cancelled = false;

    const pullSchoolRoster = async () => {
      const pullStartedAt = Date.now();
      if (inFlightMutationsRef.current > 0) return;
      try {
        const res = await fetch(
          `/api/school-roster?userId=${encodeURIComponent(userId)}&t=${Date.now()}`,
          { cache: 'no-store' },
        );
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          students?: StudentRecord[];
          nextKeyPopId?: string;
        };
        if (cancelled || inFlightMutationsRef.current > 0 || lastMutationAtRef.current > pullStartedAt) return;
        if (data.nextKeyPopId) setNextKeyPopId(data.nextKeyPopId);
        if (Array.isArray(data.students) && data.students.length > 0) {
          const filtered = data.students.filter((s) => !deletedStudentIdsRef.current.has(s.id));
          setStudents((prev) => mergeStudentRecords(prev, filtered));
        }
      } catch {
        // ignore offline/transient error
      }
    };

    void pullSchoolRoster();
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void pullSchoolRoster();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    const rosterPollId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void pullSchoolRoster();
      }
    }, 12000);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.clearInterval(rosterPollId);
    };
  }, [currentUser?.id, currentUser?.schoolId, currentUser?.schoolName]);

  const runSyncNow = useCallback(
    async (userIdOverride?: string) => {
      const uid = userIdOverride ?? currentUser?.id;
      if (!uid || syncingRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const initial = loadPendingQueue(uid).length;
      if (initial === 0) {
        setPendingCount(0);
        return;
      }
      syncingRef.current = true;
      setIsSyncing(true);
      setSyncTotal(initial);
      setPendingCount(initial);
      try {
        const res = await flushPendingQueue(uid, (remaining) => {
          setPendingCount(remaining);
        });
        if (res.synced > 0 && res.remaining === 0) {
          setSyncDoneMessage(
            `All ${res.synced} offline scan${res.synced === 1 ? '' : 's'} uploaded (${res.synced} out of ${initial})!`,
          );
          window.setTimeout(() => setSyncDoneMessage(null), 4500);
        }
      } finally {
        syncingRef.current = false;
        setIsSyncing(false);
        setPendingCount(loadPendingQueue(uid).length);
      }
    },
    [currentUser?.id],
  );

  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [showBackupSafety, setShowBackupSafety] = useState(false);
  const [backupSafetyRequired, setBackupSafetyRequired] = useState(false);

  useEffect(() => {
    if (!currentUser?.id) {
      setShowBackupSafety(false);
      setBackupSafetyRequired(false);
      return;
    }
    try {
      const lastIso = localStorage.getItem(`keypop.backupSafetyDoneAt.v1.${currentUser.id}`);
      const lastMs = lastIso ? Date.parse(lastIso) : NaN;
      const stale =
        !Number.isFinite(lastMs) || Date.now() - lastMs > 7 * 24 * 60 * 60 * 1000;
      if (stale) {
        setBackupSafetyRequired(true);
        setShowBackupSafety(true);
      }
    } catch {
      // ignore
    }
  }, [currentUser?.id]);

  useEffect(() => {
    if (!currentUser?.id) {
      setShowInstallGuide(false);
      return;
    }
    try {
      const isStandalone =
        typeof window !== 'undefined' &&
        (window.matchMedia('(display-mode: standalone)').matches ||
          Boolean((navigator as { standalone?: boolean }).standalone));
      if (isStandalone) {
        setShowInstallGuide(false);
        return;
      }
      const seen = localStorage.getItem(`keypop.installGuideSeen.v1.${currentUser.id}`);
      const createdMs = currentUser.createdAt ? Date.parse(currentUser.createdAt) : NaN;
      const isNewAccount =
        Number.isFinite(createdMs) && Date.now() - createdMs <= 48 * 60 * 60 * 1000;
      if (isNewAccount && seen !== '1') {
        setShowInstallGuide(true);
      }
    } catch {
      // ignore
    }
  }, [currentUser?.id]);

  const dismissInstallGuide = () => {
    if (currentUser?.id) {
      try {
        localStorage.setItem(`keypop.installGuideSeen.v1.${currentUser.id}`, '1');
      } catch {
        // ignore
      }
    }
    setShowInstallGuide(false);
  };

  // Track online/offline status & auto-flush pending queue when connection returns
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void runSyncNow();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [runSyncNow]);

  // Persist local workspace cache whenever state changes while logged in
  useEffect(() => {
    if (!currentUser?.id || !hydratedRef.current) return;
    saveCachedWorkspace(currentUser.id, {
      students,
      results,
      sheetMeta,
      answerKey,
      quizzes,
      ecrSheetUrl,
      ecrScriptUrl,
    });
  }, [answerKey, currentUser?.id, ecrScriptUrl, ecrSheetUrl, quizzes, results, sheetMeta, students]);

  // Load local offline cache immediately, flush pending items, then sync from server
  useEffect(() => {
    if (!currentUser) {
      hydratedRef.current = false;
      setStudents([]);
      setResults([]);
      setQuizzes([]);
      setEcrSheetUrl('');
      setEcrScriptUrl('');
      setEcrSectionLinks({});
      setPendingCount(0);
      return;
    }

    const cached = loadCachedWorkspace(currentUser.id);
    if (cached) {
      setStudents(cached.students);
      setResults(cached.results);
      void hydrateCapturedSheetsLocal(currentUser.id, cached.results).then((hydrated) => {
        setResults(hydrated);
      });
      setSheetMeta(cached.sheetMeta);
      setAnswerKey(cached.answerKey);
      setQuizzes(cached.quizzes ?? []);
      setEcrSheetUrl(cached.ecrSheetUrl ?? '');
      setEcrScriptUrl(cached.ecrScriptUrl ?? '');
      setEcrSectionLinks(cached.ecrSectionLinks ?? {});
      hydratedRef.current = true;
    }
    setPendingCount(loadPendingQueue(currentUser.id).length);

    let cancelled = false;
    const fetchSync = async () => {
      try {
        // Push any pending offline scans first so server never overwrites local work
        await runSyncNow(currentUser.id);
        if (typeof navigator !== 'undefined' && !navigator.onLine) return;

        const pullStartedAt = Date.now();
        const res = await fetch(`/api/sync?userId=${encodeURIComponent(currentUser.id)}`);
        if (!res.ok) return;
        const data = (await res.json()) as {
          students: StudentRecord[];
          results: SavedScanResult[];
          sheetMeta: SheetMetadata;
          answerKey: AnswerKey;
          quizzes?: Quiz[];
          ecrSheetUrl?: string;
          ecrScriptUrl?: string;
          ecrSectionLinks?: Record<string, EcrSectionLink>;
          docxHeaderFooter?: unknown;
          lockedSessions?: LockedStudentSession[];
        };
        if (cancelled) return;
        // Never overwrite newer local edits/deletes with an older in-flight pull response
        if (inFlightMutationsRef.current > 0 || lastMutationAtRef.current > pullStartedAt) return;

        // Always update lockedSessions so teacher is notified immediately
        setLockedSessions(data.lockedSessions ?? []);

        // Pull centralized school roster (shared across all departments in this school)
        if (currentUser.schoolName) {
          void fetch(`/api/school-roster?userId=${encodeURIComponent(currentUser.id)}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((rData: { students?: StudentRecord[]; nextKeyPopId?: string } | null) => {
              if (cancelled || !rData) return;
              if (rData.nextKeyPopId) setNextKeyPopId(rData.nextKeyPopId);
              if (Array.isArray(rData.students) && rData.students.length > 0) {
                setStudents((prev) => mergeStudentRecords(prev, rData.students!));
              }
            })
            .catch(() => {});
        }

        // Only overwrite local state if queue is empty (all offline work safely synced)
        if (loadPendingQueue(currentUser.id).length === 0) {
          const cached = loadCachedWorkspace(currentUser.id);
          const alreadySyncedOnce = (() => {
            try {
              return localStorage.getItem(`keypop.cloudSyncedOnce.${currentUser.id}`) === '1';
            } catch {
              return false;
            }
          })();
          const cloudIsEmpty =
            data.students.length === 0 &&
            data.results.length === 0 &&
            (data.quizzes?.length ?? 0) === 0;
          const localHasData =
            Boolean(cached) &&
            (cached!.students.length > 0 ||
              cached!.results.length > 0 ||
              (cached!.quizzes?.length ?? 0) > 0);

          if (!alreadySyncedOnce && cloudIsEmpty && localHasData && cached) {
            try {
              localStorage.setItem(`keypop.cloudSyncedOnce.${currentUser.id}`, '1');
            } catch {
              // ignore
            }
            // One-time auto-recover of teacher's cached students/quizzes/results into a brand-new cloud DB
            void fetch(`/api/sync?userId=${encodeURIComponent(currentUser.id)}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                students: cached.students,
                results: cached.results,
                sheetMeta: cached.sheetMeta,
                answerKey: cached.answerKey,
                quizzes: cached.quizzes ?? [],
              }),
            }).catch(() => {});
            return;
          }

          const nextSheetUrl = data.ecrSheetUrl ?? '';
          const nextScriptUrl = data.ecrScriptUrl ?? '';
          const nextSectionLinks = data.ecrSectionLinks ?? {};
          const cleanStudents = data.students.filter((s) => !deletedStudentIdsRef.current.has(s.id));
          const cleanResults = data.results.filter((r) => !deletedResultIdsRef.current.has(r.id));
          const cleanQuizzes = (data.quizzes ?? []).filter((q) => !deletedQuizIdsRef.current.has(q.id));

          setStudents((prev) =>
            currentUser.schoolName || currentUser.schoolId
              ? mergeStudentRecords(prev, cleanStudents)
              : cleanStudents,
          );

          // Notify teacher immediately when a new online student answer sheet is submitted
          if (knownResultIdsRef.current === null) {
            knownResultIdsRef.current = new Set(cleanResults.map((r) => r.id));
          } else {
            const newlySubmitted = cleanResults.filter(
              (r) => !knownResultIdsRef.current!.has(r.id) && r.id.startsWith('online-'),
            );
            for (const r of cleanResults) knownResultIdsRef.current.add(r.id);
            if (newlySubmitted.length > 0 && !cancelled) {
              const first = newlySubmitted[0];
              const msg =
                newlySubmitted.length === 1
                  ? `${first.fullName} (${first.section || 'Online'}) turned in ${first.testTitle}: ${first.score}/${first.total} (${Math.round(first.percentage)}%)`
                  : `${newlySubmitted.length} students just turned in their online answer sheets!`;
              setOnlineSubmitNotice(msg);
              window.setTimeout(() => setOnlineSubmitNotice(null), 10000);
              if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
                try {
                  new Notification('Online Answer Sheet Submitted', { body: msg });
                } catch {
                  // ignore
                }
              }
            }
          }
          void hydrateCapturedSheetsLocal(currentUser.id, cleanResults).then((hydrated) => {
            if (cancelled || inFlightMutationsRef.current > 0 || lastMutationAtRef.current > pullStartedAt) return;
            setResults((prev) => {
              const localImgMap = new Map<string, string>();
              for (const item of prev) {
                if (item.capturedImageUrl) localImgMap.set(item.id, item.capturedImageUrl);
              }
              return hydrated.map((item) =>
                item.capturedImageUrl
                  ? item
                  : localImgMap.has(item.id)
                    ? { ...item, capturedImageUrl: localImgMap.get(item.id) }
                    : item,
              );
            });
          });
          setSheetMeta(data.sheetMeta);
          setAnswerKey(data.answerKey);
          setQuizzes(cleanQuizzes);
          setEcrSheetUrl(nextSheetUrl);
          setEcrScriptUrl(nextScriptUrl);
          setEcrSectionLinks(nextSectionLinks);
          try {
            localStorage.setItem(`keypop.ecrSheetUrl.${currentUser.id}`, nextSheetUrl);
            localStorage.setItem(`keypop.ecrUrl.${currentUser.id}`, nextScriptUrl);
            localStorage.setItem(
              `keypop.ecrSectionLinks.${currentUser.id}`,
              JSON.stringify(nextSectionLinks),
            );
            if (data.docxHeaderFooter) {
              localStorage.setItem(
                `keypop.docxHeaderFooter.${currentUser.id}`,
                JSON.stringify(data.docxHeaderFooter),
              );
            }
          } catch {
            // ignore
          }
          saveCachedWorkspace(currentUser.id, {
            students: data.students,
            results: data.results,
            sheetMeta: data.sheetMeta,
            answerKey: data.answerKey,
            quizzes: data.quizzes ?? [],
            ecrSheetUrl: nextSheetUrl,
            ecrScriptUrl: nextScriptUrl,
            ecrSectionLinks: nextSectionLinks,
          });
        }
        hydratedRef.current = true;
      } catch {
        // Offline: keep using local cached workspace
        hydratedRef.current = true;
      }
    };

    void fetchSync();

    const refreshWhenFocused = () => {
      if (
        typeof navigator !== 'undefined' &&
        navigator.onLine &&
        !syncingRef.current &&
        loadPendingQueue(currentUser.id).length === 0
      ) {
        void fetchSync();
      }
    };
    window.addEventListener('focus', refreshWhenFocused);
    const pollId = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshWhenFocused();
    }, 8000);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', refreshWhenFocused);
      window.clearInterval(pollId);
    };
  }, [currentUser?.id, runSyncNow]);

  const pushSync = async (
    patch: Partial<{
      students: StudentRecord[];
      results: SavedScanResult[];
      sheetMeta: SheetMetadata;
      answerKey: AnswerKey;
      quizzes: Quiz[];
      ecrSheetUrl: string;
      ecrScriptUrl: string;
    }>,
  ) => {
    if (!currentUser) return;
    lastMutationAtRef.current = Date.now();
    try {
      localStorage.setItem(`keypop.cloudSyncedOnce.${currentUser.id}`, '1');
    } catch {
      // ignore
    }
    saveCachedWorkspace(currentUser.id, {
      students: patch.students ?? students,
      results: patch.results ?? results,
      sheetMeta: patch.sheetMeta ?? sheetMeta,
      answerKey: patch.answerKey ?? answerKey,
      quizzes: patch.quizzes ?? quizzes,
      ecrSheetUrl: patch.ecrSheetUrl ?? ecrSheetUrl,
      ecrScriptUrl: patch.ecrScriptUrl ?? ecrScriptUrl,
      ecrSectionLinks,
    });
    void autoSaveBackupToConnectedFolder(currentUser.id, {
      version: 1,
      updatedAt: new Date().toISOString(),
      userId: currentUser.id,
      userEmail: currentUser.email,
      students: patch.students ?? students,
      results: patch.results ?? results,
      sheetMeta: patch.sheetMeta ?? sheetMeta,
      answerKey: patch.answerKey ?? answerKey,
      quizzes: patch.quizzes ?? quizzes,
    });
    const cloudPatch = patch.results
      ? {
          ...patch,
          results: patch.results.map((r) => {
            if (!r.capturedImageUrl) return r;
            const { capturedImageUrl: _img, ...rest } = r;
            return rest;
          }),
        }
      : patch;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const next = enqueuePendingItem(currentUser.id, {
        id: `sync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'sync_patch',
        patch: cloudPatch,
        createdAt: new Date().toISOString(),
      });
      setPendingCount(next.length);
      return;
    }
    inFlightMutationsRef.current += 1;
    try {
      const res = await fetch(`/api/sync?userId=${encodeURIComponent(currentUser.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cloudPatch),
      });
      if (!res.ok) throw new Error('Sync failed');
    } catch {
      const next = enqueuePendingItem(currentUser.id, {
        id: `sync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'sync_patch',
        patch,
        createdAt: new Date().toISOString(),
      });
      setPendingCount(next.length);
    } finally {
      lastMutationAtRef.current = Date.now();
      inFlightMutationsRef.current = Math.max(0, inFlightMutationsRef.current - 1);
    }
  };

  const studentQueryParams = (() => {
    if (typeof window === 'undefined') return null;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('studentQuiz') === '1') {
      const t = (sp.get('t') ?? '').trim();
      const q = (sp.get('q') ?? '').trim();
      const stu = (sp.get('stu') ?? '').trim();
      if (t && q) return { teacherId: t, quizId: q, stu };
    }
    return null;
  })();

  if (studentQueryParams) {
    return (
      <StudentOnlineSheet
        teacherId={studentQueryParams.teacherId}
        quizId={studentQueryParams.quizId}
        prefilledStudentKey={studentQueryParams.stu || undefined}
      />
    );
  }

  if (!currentUser) {
    return (
      <>
        {showSplash && <SplashScreen onDone={() => setShowSplash(false)} />}
        <LoginPage onLoginSuccess={(user) => setCurrentUser(user)} />
        {!showSplash && activeAnnouncement && !announcementDismissed && (
          <AnnouncementModal
            announcement={activeAnnouncement}
            onClose={() => setAnnouncementDismissed(true)}
          />
        )}
      </>
    );
  }

  // Each teacher now has their own private workspace (students, results, quizzes)
  const visibleQuizzes = quizzes;

  // ── Open global camera scanner from nav ────────────────────────────
  const openNavCameraScanner = () => {
    const target: Quiz = selectedQuiz ??
      visibleQuizzes[0] ?? {
        id: 'default-active',
        name: sheetMeta.testTitle || 'Quick Scan Quiz',
        questionCount: sheetMeta.questionCount,
        includeOptionE: Boolean(sheetMeta.includeOptionE),
        department: currentUser.department,
        gradeLevel: currentUser.gradeLevel,
        answerKey,
        createdAt: new Date().toISOString(),
        subtitle: sheetMeta.subtitle,
      };
    setGlobalScanQuiz(target);
    setGlobalScanOpen(true);
  };

  // ── Quiz CRUD ──────────────────────────────────────────────────────
  const handleCreateQuiz = (
    name: string,
    questionCount: QuestionCount,
    includeOptionE: boolean,
    department: string,
    gradeLevel: string,
    assignedClasses?: string[],
    assessmentType?: AssessmentType,
    pairedPreTestId?: string,
  ) => {
    const typeLabel = ASSESSMENT_TYPE_LABELS[assessmentType ?? 'quiz'];
    const newQuiz: Quiz = {
      id: `quiz-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      questionCount,
      includeOptionE,
      assessmentType: assessmentType ?? 'quiz',
      pairedPreTestId,
      department,
      gradeLevel,
      assignedClasses: assignedClasses && assignedClasses.length > 0 ? assignedClasses : undefined,
      answerKey: createEmptyAnswerKey(questionCount),
      createdAt: new Date().toISOString(),
      subtitle: `${typeLabel} • ${questionCount} Questions • ${includeOptionE ? 'A–E' : 'A–D'}`,
    };
    const next = [newQuiz, ...quizzes];
    setQuizzes(next);
    setShowNewQuizModal(false);
    setSelectedQuiz(newQuiz);
    void pushSync({ quizzes: next });
  };

  const handleUpdateQuizMeta = (quizId: string, patch: Partial<Quiz>) => {
    const next = quizzes.map((q) => (q.id === quizId ? { ...q, ...patch } : q));
    setQuizzes(next);
    if (selectedQuiz?.id === quizId) {
      setSelectedQuiz((prev) => (prev ? { ...prev, ...patch } : prev));
    }
    if (docxModalQuiz?.id === quizId) {
      setDocxModalQuiz((prev) => (prev ? { ...prev, ...patch } : prev));
    }
    void pushSync({ quizzes: next });
  };

  const handleUpdateIncludeOptionE = (quizId: string, includeOptionE: boolean) => {
    const next = quizzes.map((q) => (q.id === quizId ? { ...q, includeOptionE } : q));
    setQuizzes(next);
    if (selectedQuiz?.id === quizId) {
      setSelectedQuiz((prev) => (prev ? { ...prev, includeOptionE } : prev));
    }
    if (globalScanQuiz?.id === quizId) {
      setGlobalScanQuiz((prev) => (prev ? { ...prev, includeOptionE } : prev));
    }
    void pushSync({ quizzes: next });
  };

  const handleUpdateAnswerKey = (quizId: string, key: AnswerKey) => {
    const next = quizzes.map((q) => (q.id === quizId ? { ...q, answerKey: key } : q));
    setQuizzes(next);
    if (selectedQuiz?.id === quizId) {
      setSelectedQuiz((prev) => (prev ? { ...prev, answerKey: key } : prev));
    }
    // Also update globalScanQuiz if open
    if (globalScanQuiz?.id === quizId) {
      setGlobalScanQuiz((prev) => (prev ? { ...prev, answerKey: key } : prev));
    }
    void pushSync({ quizzes: next });
  };

  const handleDeleteQuiz = (quizId: string) => {
    deletedQuizIdsRef.current.add(quizId);
    const next = quizzes.filter((q) => q.id !== quizId);
    setQuizzes(next);
    if (selectedQuiz?.id === quizId) setSelectedQuiz(null);
    void pushSync({ quizzes: next });
  };

  const handleClearResults = (quizId: string) => {
    const quiz = quizzes.find((q) => q.id === quizId);
    if (!quiz) return;
    for (const r of results) {
      if (r.testTitle === quiz.name) deletedResultIdsRef.current.add(r.id);
    }
    const next = results.filter((r) => r.testTitle !== quiz.name);
    setResults(next);
    void pushSync({ results: next });
  };

  // ── Results CRUD (offline-safe with pending queue + IndexedDB) ────
  const handleSaveResult = (rawResult: SavedScanResult) => {
    const result: SavedScanResult = {
      ...rawResult,
      ...(currentUser.schoolId ? { schoolId: currentUser.schoolId } : {}),
      ...(currentUser.schoolName ? { schoolName: currentUser.schoolName } : {}),
      ...(rawResult.department || currentUser.department
        ? { department: rawResult.department || currentUser.department }
        : {}),
      scannedByUserId: currentUser.id,
    };
    setResults((prev) => {
      const nextResults = [result, ...prev];
      saveCachedWorkspace(currentUser.id, {
        students,
        results: nextResults,
        sheetMeta,
        answerKey,
        quizzes,
        ecrSheetUrl,
        ecrScriptUrl,
        ecrSectionLinks,
      });
      return nextResults;
    });
    void saveCapturedSheetLocal(currentUser.id, result);
    void autoSaveCapturedSheetToConnectedFolder(currentUser.id, result);
    void requestPersistentStoragePermission();
    const { capturedImageUrl: _localOnlyImg, ...cloudResult } = result;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const next = enqueuePendingItem(currentUser.id, {
        id: `res-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'save_result',
        result: cloudResult,
        createdAt: new Date().toISOString(),
      });
      setPendingCount(next.length);
      return;
    }
    void fetch(`/api/results?userId=${encodeURIComponent(currentUser.id)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cloudResult),
    })
      .then((res) => {
        if (!res.ok) throw new Error('Save failed');
      })
      .catch(() => {
        const next = enqueuePendingItem(currentUser.id, {
          id: `res-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: 'save_result',
          result: cloudResult,
          createdAt: new Date().toISOString(),
        });
        setPendingCount(next.length);
      });
  };

  const handleDeleteResult = (id: string) => {
    deletedResultIdsRef.current.add(id);
    const next = results.filter((item) => item.id !== id);
    setResults(next);
    void deleteCapturedSheetLocal(id);
    void pushSync({ results: next });
  };

  const handleReplaceResult = (oldId: string, newResult: SavedScanResult) => {
    const next = [newResult, ...results.filter((item) => item.id !== oldId)];
    setResults(next);
    void saveCapturedSheetLocal(currentUser.id, newResult);
    void autoSaveCapturedSheetToConnectedFolder(currentUser.id, newResult);
    void pushSync({ results: next });
  };

  // ── Sheet / answer key (global for Sheets tab) ─────────────────────
  const handleChangeSheetMeta = (next: SheetMetadata) => {
    setSheetMeta(next);
    void pushSync({ sheetMeta: next });
  };

  // ── Students ───────────────────────────────────────────────────────
  const handleChangeStudents = (next: StudentRecord[]) => {
    setStudents(next);
    void autoSaveStudentsToConnectedFolder(currentUser.id, next);
    void pushSync({ students: next });
  };

  const handleMergeStudents = (incoming: StudentRecord[]) => {
    setStudents((prev) => {
      const next = mergeStudentRecords(prev, incoming);
      void autoSaveStudentsToConnectedFolder(currentUser.id, next);
      void pushSync({ students: next });
      return next;
    });
  };

  const handleUpsertStudent = (student: StudentRecord) => {
    setStudents((prev) => {
      const next = mergeStudentRecords(prev, [student]);
      void pushSync({ students: next });
      return next;
    });
  };

  const handleLoadSampleRoster = () => {
    handleMergeStudents([...SAMPLE_STUDENT_ROSTER]);
  };

  const handleUnlockStudent = async (opts: { sessionId?: string; unlockAllQuizId?: string }) => {
    if (!currentUser) return;
    try {
      const res = await fetch(`/api/unlock-student?userId=${encodeURIComponent(currentUser.id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(opts),
      });
      const data = (await res.json()) as { lockedSessions?: LockedStudentSession[] };
      if (res.ok && data.lockedSessions) {
        setLockedSessions(data.lockedSessions);
      }
    } catch {
      // ignore network error
    }
  };

  // ── Nav summary counts & 7-day trial / license expiry check ──────────
  const isLicenseExpired =
    currentUser.role !== 'developer' &&
    currentUser.licenseDuration !== 'lifetime' &&
    Boolean(currentUser.licenseExpiresAt) &&
    new Date(currentUser.licenseExpiresAt as string).getTime() <= Date.now();
  const effectiveTab: NavTab = isLicenseExpired && activeTab !== 'about' ? 'account' : activeTab;

  const availableSections = Array.from(
    new Set(
      students
        .map((s) => (s.quizClass || s.section || '').trim())
        .filter(Boolean),
    ),
  ).sort();

  const questionCount = sheetMeta.questionCount;
  let keyReadyCount = 0;
  for (let q = 1; q <= questionCount; q++) {
    if (answerKey[q]) keyReadyCount++;
  }

  return (
    <div>
      {showSplash && <SplashScreen onDone={() => setShowSplash(false)} />}
      <HeaderNav
        activeTab={effectiveTab}
        onSelectTab={(tab) => {
          setActiveTab(isLicenseExpired && tab !== 'about' ? 'account' : tab);
          setSelectedQuiz(null);
        }}
        onOpenCameraScan={() => {
          if (isLicenseExpired) {
            setActiveTab('account');
            return;
          }
          openNavCameraScanner();
        }}
        onOpenDownloadsHub={() => {
          setDownloadsInitQuiz(selectedQuiz?.name);
          setDownloadsInitSection('ALL');
          setDownloadsHubOpen(true);
        }}
        onOpenInstallGuide={() => setShowInstallGuide(true)}
        onOpenBackupSafety={() => {
          setBackupSafetyRequired(false);
          setShowBackupSafety(true);
        }}
        questionCount={questionCount}
        keyReadyCount={keyReadyCount}
        studentsCount={students.length}
        resultsCount={results.length}
        quizzesCount={visibleQuizzes.length}
        currentUserId={currentUser.id}
        currentUserReferralCode={currentUser.referralCode}
        currentUserEmail={currentUser.email}
        currentUserName={currentUser.fullName}
        onLogout={() => {
          setGlobalScanOpen(false);
          setSelectedQuiz(null);
          setCurrentUser(null);
        }}
      />

      {/* ── Global full-screen scanner overlay (from nav Camera button) ── */}
      {globalScanOpen && globalScanQuiz && (
        <FullScreenScanner
          questionCount={globalScanQuiz.questionCount}
          includeOptionE={Boolean(globalScanQuiz.includeOptionE)}
          sections={globalScanQuiz.sections}
          answerKey={globalScanQuiz.answerKey}
          testTitle={globalScanQuiz.name}
          students={students}
          existingResults={results}
          isOnline={isOnline}
          pendingCount={pendingCount}
          syncTotal={syncTotal}
          isSyncing={isSyncing}
          onSaveResult={(r) => handleSaveResult({ ...r, testTitle: globalScanQuiz.name })}
          onReplaceResult={(oldId, newR) =>
            handleReplaceResult(oldId, { ...newR, testTitle: globalScanQuiz.name })
          }
          onUpsertStudent={handleUpsertStudent}
          onExit={() => setGlobalScanOpen(false)}
        />
      )}

      {/* ── Offline & Live Pending Sync Bar ("X out of Y uploaded") ── */}
      {(!isOnline || pendingCount > 0 || isSyncing || syncDoneMessage) && (
        <div
          className={`sync-status-banner no-print ${
            syncDoneMessage && !isSyncing && pendingCount === 0
              ? 'sync-done'
              : isOnline
                ? 'sync-online'
                : 'sync-offline'
          }`}
        >
          <div className="sync-status-inner" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.45rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                {isSyncing ? (
                  <RefreshCw size={16} className="spin-icon" />
                ) : syncDoneMessage && pendingCount === 0 ? (
                  <CheckCircle2 size={16} />
                ) : (
                  <WifiOff size={16} />
                )}
                <span>
                  {isSyncing && syncTotal > 0
                    ? `Uploading offline scans: ${Math.max(0, syncTotal - pendingCount)} out of ${syncTotal} uploaded (${pendingCount} left)`
                    : syncDoneMessage && pendingCount === 0
                      ? syncDoneMessage
                      : !isOnline
                        ? `Offline Mode — ${pendingCount} scan${pendingCount === 1 ? '' : 's'} saved locally (auto-syncs when online)`
                        : `${pendingCount} offline scan${pendingCount === 1 ? '' : 's'} ready to upload`}
                </span>
              </div>
              {isOnline && pendingCount > 0 && !isSyncing && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ background: '#ffffff', color: '#14532d', fontWeight: 700 }}
                  onClick={() => void runSyncNow()}
                >
                  <RefreshCw size={14} />
                  <span>Sync Now ({pendingCount})</span>
                </button>
              )}
            </div>

            {isSyncing && syncTotal > 0 && (
              <div className="sync-progress-track" aria-label="Upload progress">
                <div
                  className="sync-progress-fill"
                  style={{
                    width: `${Math.min(100, Math.round((Math.max(0, syncTotal - pendingCount) / syncTotal) * 100))}%`,
                  }}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Teacher Alert: Locked Students (3 Tab-Switch Warnings) ── */}
      {(() => {
        const activeLocked = lockedSessions.filter((s) => s.status === 'locked');
        if (activeLocked.length === 0) return null;
        return (
          <div className="kp-lock-alert-banner no-print">
            <div className="sync-status-inner">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                <Lock size={16} />
                <span>
                  <strong>{activeLocked.length}</strong> student{activeLocked.length === 1 ? '' : 's'} locked out
                  (left exam screen 3 times)
                </span>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                style={{ background: '#ffffff', color: '#991b1b', fontWeight: 800 }}
                onClick={() => setShowUnlockModal(true)}
              >
                <Unlock size={14} />
                <span>Review &amp; Unlock ({activeLocked.length})</span>
              </button>
            </div>
          </div>
        );
      })()}

      <main className="app-main">
        {/* ── HOME DASHBOARD ── */}
        {effectiveTab === 'home' && (
          <>
            <HomeDashboard
              papersChecked={results.length}
              quizzesCount={visibleQuizzes.length}
              classesCount={
                new Set(
                  students
                    .map((s) => (s.quizClass || `${s.gradeLevel} - ${s.section}`).trim())
                    .filter(Boolean)
                ).size
              }
              studentsCount={students.length}
              needsReviewCount={results.filter((r) => r.status === 'Needs Review').length}
              quizzes={visibleQuizzes}
              currentUserName={currentUser.fullName}
              currentUserEmail={currentUser.email}
              onSelectTab={(tab) => { setActiveTab(tab); setSelectedQuiz(null); }}
              onOpenCameraScan={openNavCameraScanner}
              onScanQuiz={(quizId) => {
                if (isLicenseExpired) {
                  setActiveTab('account');
                  return;
                }
                const target = visibleQuizzes.find((q) => q.id === quizId);
                if (target) {
                  setGlobalScanQuiz(target);
                  setGlobalScanOpen(true);
                }
              }}
              onDownloadQuizSheet={(quizId) => {
                const target = visibleQuizzes.find((q) => q.id === quizId);
                if (target) {
                  handleChangeSheetMeta({
                    ...sheetMeta,
                    testTitle: target.name,
                    questionCount: target.questionCount,
                    includeOptionE: Boolean(target.includeOptionE),
                    subject: target.subject ?? sheetMeta.subject,
                  });
                }
                setActiveTab('sheets');
                setSelectedQuiz(null);
              }}
              onSyncQuizToEcr={(quizId) => {
                const target = visibleQuizzes.find((q) => q.id === quizId);
                if (target) setEcrModalQuiz(target);
              }}
              onOpenQuizDocx={(quizId) => {
                const target = visibleQuizzes.find((q) => q.id === quizId);
                if (target) setDocxModalQuiz(target);
              }}
              onCopyStudentLink={(quizId) => {
                const target = visibleQuizzes.find((q) => q.id === quizId);
                if (target) {
                  setStudentLinksModalQuiz(target);
                }
              }}
              onEditQuizKey={(quizId) => {
                const target = visibleQuizzes.find((q) => q.id === quizId);
                if (target) {
                  setSelectedQuiz(target);
                  setActiveTab('quizzes');
                }
              }}
              onDeleteQuiz={handleDeleteQuiz}
              onCreateQuiz={() => setShowNewQuizModal(true)}
            />
            {showNewQuizModal && (
              <NewQuizModal
                currentUser={currentUser}
                availableSections={availableSections}
                preTestOptions={visibleQuizzes.filter(
                  (q) => q.assessmentType === 'pre_test' || /pre[- ]?test/i.test(q.name),
                )}
                onClose={() => setShowNewQuizModal(false)}
                onCreate={handleCreateQuiz}
              />
            )}
          </>
        )}

        {/* ── QUIZZES TAB ── */}
        {effectiveTab === 'quizzes' && !selectedQuiz && (
          <>
            <QuizList
              quizzes={visibleQuizzes}
              results={results}
              availableSections={availableSections}
              currentUser={currentUser}
              onSelectQuiz={(q) => setSelectedQuiz(q)}
              onCreateQuiz={() => setShowNewQuizModal(true)}
              onUpdateQuiz={handleUpdateQuizMeta}
            />
            {showNewQuizModal && (
              <NewQuizModal
                currentUser={currentUser}
                availableSections={availableSections}
                preTestOptions={visibleQuizzes.filter(
                  (q) => q.assessmentType === 'pre_test' || /pre[- ]?test/i.test(q.name),
                )}
                onClose={() => setShowNewQuizModal(false)}
                onCreate={handleCreateQuiz}
              />
            )}
          </>
        )}

        {effectiveTab === 'quizzes' && selectedQuiz && (
          <QuizMenu
            quiz={selectedQuiz}
            allQuizzes={visibleQuizzes}
            allResults={results}
            teacherId={currentUser.id}
            isAdmin={isSuperAdminRole(currentUser.role)}
            defaultDepartment={currentUser.department}
            defaultGradeLevel={currentUser.gradeLevel}
            defaultTeacherName={currentUser.fullName}
            defaultSchoolName={currentUser.schoolName}
            results={results}
            students={students}
            onBack={() => setSelectedQuiz(null)}
            onUpdateAnswerKey={handleUpdateAnswerKey}
            onUpdateIncludeOptionE={handleUpdateIncludeOptionE}
            onUpdateQuiz={handleUpdateQuizMeta}
            onSaveResult={handleSaveResult}
            onReplaceResult={handleReplaceResult}
            onUpsertStudent={handleUpsertStudent}
            isOnline={isOnline}
            pendingCount={pendingCount}
            isSyncing={isSyncing}
            onDeleteResult={handleDeleteResult}
            onClearResults={handleClearResults}
            onDeleteQuiz={handleDeleteQuiz}
            onLoadSampleRoster={handleLoadSampleRoster}
            onOpenDownloadsHub={(section) => {
              setDownloadsInitQuiz(selectedQuiz.name);
              setDownloadsInitSection(section || 'ALL');
              setDownloadsHubOpen(true);
            }}
          />
        )}

        {/* ── CLASSES TAB ── */}
        {effectiveTab === 'classes' && (
          <ClassesView
            students={students}
            results={results}
            questionCount={questionCount}
            quizName={sheetMeta.testTitle}
            answerKey={answerKey}
            onGoToStudents={() => setActiveTab('students')}
            onOpenCameraScan={openNavCameraScanner}
            onOpenDownloadsHub={(section) => {
              setDownloadsInitQuiz(undefined);
              setDownloadsInitSection(section || 'ALL');
              setDownloadsHubOpen(true);
            }}
            onDeleteClass={(quizClass) => {
              const nextStudents = students.filter(
                (s) => (s.quizClass || s.section || 'Unassigned') !== quizClass,
              );
              const nextResults = results.filter(
                (r) => (r.quizClass || r.section || 'Unassigned') !== quizClass,
              );
              setStudents(nextStudents);
              setResults(nextResults);
              void pushSync({ students: nextStudents, results: nextResults });
            }}
            onDeleteStudent={(studentId) => {
              deletedStudentIdsRef.current.add(studentId);
              const target = students.find((s) => s.id === studentId);
              const nextStudents = students.filter((s) => s.id !== studentId);
              const nextResults = target
                ? results.filter((r) => {
                    if (target.scanmoId && r.scanmoId && r.scanmoId === target.scanmoId) {
                      return false;
                    }
                    const sameName =
                      (r.fullName || '').trim().toLowerCase() ===
                      (target.fullName || '').trim().toLowerCase();
                    const sameClass =
                      (r.quizClass || r.section || '').trim().toLowerCase() ===
                      (target.quizClass || target.section || '').trim().toLowerCase();
                    return !(sameName && sameClass);
                  })
                : results;
              setStudents(nextStudents);
              setResults(nextResults);
              void pushSync({ students: nextStudents, results: nextResults });
              if (currentUser?.id) {
                void fetch(
                  `/api/school-roster/${encodeURIComponent(studentId)}?userId=${encodeURIComponent(currentUser.id)}`,
                  { method: 'DELETE' },
                ).catch(() => {});
              }
            }}
            onUpdateResult={(updated) => handleReplaceResult(updated.id, updated)}
          />
        )}

        {/* ── STUDENTS TAB ── */}
        {effectiveTab === 'students' && (
          <StudentRoster
            students={students}
            userId={currentUser.id}
            userRole={currentUser.role}
            schoolName={currentUser.schoolName}
            department={currentUser.department}
            nextKeyPopId={nextKeyPopId}
            onSchoolRosterSynced={(nextList, nextId) => {
              setStudents(nextList);
              if (nextId) setNextKeyPopId(nextId);
            }}
            onChangeStudents={handleChangeStudents}
            onMergeStudents={handleMergeStudents}
            onDeleteStudent={(studentId) => {
              deletedStudentIdsRef.current.add(studentId);
              const target = students.find((s) => s.id === studentId);
              const nextStudents = students.filter((s) => s.id !== studentId);
              const nextResults = target
                ? results.filter((r) => {
                    if (target.scanmoId && r.scanmoId && r.scanmoId === target.scanmoId) {
                      return false;
                    }
                    const sameName =
                      (r.fullName || '').trim().toLowerCase() ===
                      (target.fullName || '').trim().toLowerCase();
                    const sameClass =
                      (r.quizClass || r.section || '').trim().toLowerCase() ===
                      (target.quizClass || target.section || '').trim().toLowerCase();
                    return !(sameName && sameClass);
                  })
                : results;
              setStudents(nextStudents);
              setResults(nextResults);
              void pushSync({ students: nextStudents, results: nextResults });
              if (currentUser?.id) {
                void fetch(
                  `/api/school-roster/${encodeURIComponent(studentId)}?userId=${encodeURIComponent(currentUser.id)}`,
                  { method: 'DELETE' },
                ).catch(() => {});
              }
            }}
          />
        )}

        {/* ── ANSWER SHEETS TAB ── */}
        {effectiveTab === 'sheets' && (
          <AnswerSheetGenerator
            metadata={sheetMeta}
            availableSections={availableSections}
            students={students}
            onChangeMetadata={handleChangeSheetMeta}
          />
        )}

        {/* ── MOBILE REPORTS TAB ── */}
        {effectiveTab === 'reports' && (
          <MobileReportsView
            results={results}
            students={students}
            quizzes={visibleQuizzes}
            isAdmin={isSuperAdminRole(currentUser.role)}
            defaultSubject={currentUser.department}
            schoolName={currentUser.schoolName}
            defaultTeacherName={currentUser.fullName}
            defaultGradeLevel={currentUser.gradeLevel}
            onUpdateResult={(updated) => handleReplaceResult(updated.id, updated)}
            onOpenDownloadsHub={() => {
              setDownloadsInitQuiz(undefined);
              setDownloadsInitSection('ALL');
              setDownloadsHubOpen(true);
            }}
            onSyncQuizToEcr={(quizTitle) => {
              const target = visibleQuizzes.find((q) => q.name === quizTitle);
              if (target) setEcrModalQuiz(target);
            }}
            onOpenQuizResults={(testTitle) => {
              const found = visibleQuizzes.find((q) => q.name === testTitle);
              if (found) {
                setSelectedQuiz(found);
              }
              setActiveTab('quizzes');
            }}
          />
        )}

        {/* ── ACCOUNT TAB ── */}
        {effectiveTab === 'account' && (
          <MyAccount
            currentUser={currentUser}
            licenseExpired={isLicenseExpired}
            ecrSheetUrl={ecrSheetUrl}
            ecrScriptUrl={ecrScriptUrl}
            ecrSectionLinks={ecrSectionLinks}
            sections={Array.from(
              new Set(
                students
                  .map((s) => (s.quizClass || s.section || '').trim())
                  .filter(Boolean),
              ),
            ).sort()}
            onSaveEcrLinks={(next) => {
              setEcrSheetUrl(next.ecrSheetUrl);
              setEcrScriptUrl(next.ecrScriptUrl);
              if (next.ecrSectionLinks) setEcrSectionLinks(next.ecrSectionLinks);
              try {
                localStorage.setItem(`keypop.ecrSheetUrl.${currentUser.id}`, next.ecrSheetUrl);
                localStorage.setItem(`keypop.ecrUrl.${currentUser.id}`, next.ecrScriptUrl);
                if (next.ecrSectionLinks) {
                  localStorage.setItem(
                    `keypop.ecrSectionLinks.${currentUser.id}`,
                    JSON.stringify(next.ecrSectionLinks),
                  );
                }
              } catch {
                // ignore
              }
              void pushSync({
                ecrSheetUrl: next.ecrSheetUrl,
                ecrScriptUrl: next.ecrScriptUrl,
                ...(next.ecrSectionLinks ? { ecrSectionLinks: next.ecrSectionLinks } : {}),
              });
            }}
            onUserUpdated={(updated) => setCurrentUser(updated)}
            onLogout={() => setCurrentUser(null)}
            workspaceData={{
              version: 1,
              updatedAt: new Date().toISOString(),
              userId: currentUser.id,
              userEmail: currentUser.email,
              students,
              results,
              sheetMeta,
              answerKey,
              quizzes,
              ecrSheetUrl,
              ecrScriptUrl,
              ecrSectionLinks,
            }}
            onRestoreWorkspace={(restored) => {
              setStudents(restored.students ?? []);
              setResults(restored.results ?? []);
              if (restored.sheetMeta) setSheetMeta(restored.sheetMeta);
              if (restored.answerKey) setAnswerKey(restored.answerKey);
              if (restored.quizzes) setQuizzes(restored.quizzes);
              if (restored.ecrSheetUrl !== undefined) setEcrSheetUrl(restored.ecrSheetUrl);
              if (restored.ecrScriptUrl !== undefined) setEcrScriptUrl(restored.ecrScriptUrl);
              if (restored.ecrSectionLinks) setEcrSectionLinks(restored.ecrSectionLinks);
              void saveAllCapturedSheetsLocal(currentUser.id, restored.results ?? []);
              void pushSync({
                students: restored.students ?? [],
                results: restored.results ?? [],
                sheetMeta: restored.sheetMeta,
                answerKey: restored.answerKey,
                quizzes: restored.quizzes ?? [],
              });
            }}
          />
        )}

        {/* ── ABOUT TAB (Desktop / Laptop only) ── */}
        {effectiveTab === 'about' && (
          <div className="desktop-only-about">
            <AboutPage />
          </div>
        )}
      </main>

      {studentLinksModalQuiz && (
        <StudentOnlineLinksModal
          quiz={studentLinksModalQuiz}
          teacherId={currentUser.id}
          students={students}
          onClose={() => setStudentLinksModalQuiz(null)}
        />
      )}

      {onlineSubmitNotice && (
        <div
          className="no-print"
          role="status"
          style={{
            position: 'fixed',
            top: '1rem',
            right: '1rem',
            left: '1rem',
            maxWidth: 460,
            margin: '0 auto',
            zIndex: 270,
            background: '#14532d',
            color: '#ffffff',
            border: '1.5px solid #86efac',
            borderRadius: 12,
            padding: '0.75rem 1rem',
            boxShadow: '0 14px 35px rgba(15, 23, 42, 0.35)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.65rem',
          }}
        >
          <div style={{ fontSize: '0.86rem', fontWeight: 700, lineHeight: 1.4 }}>
            📩 {onlineSubmitNotice}
          </div>
          <button
            type="button"
            onClick={() => setOnlineSubmitNotice(null)}
            aria-label="Dismiss notification"
            style={{
              background: 'rgba(255,255,255,0.18)',
              border: 'none',
              color: '#ffffff',
              borderRadius: 6,
              padding: '0.25rem 0.45rem',
              cursor: 'pointer',
            }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {docxModalQuiz && (
        <DocxReportModal
          quiz={docxModalQuiz}
          quizName={docxModalQuiz.name}
          subject={docxModalQuiz.subject || docxModalQuiz.department || currentUser.department}
          gradeLevel={docxModalQuiz.gradeLevel || currentUser.gradeLevel}
          defaultDepartment={currentUser.department}
          defaultTeacherName={currentUser.fullName}
          defaultSchoolName={currentUser.schoolName}
          questionCount={docxModalQuiz.questionCount}
          answerKey={docxModalQuiz.answerKey}
          results={results.filter((r) => r.testTitle === docxModalQuiz.name)}
          initialSection={docxModalSection}
          teacherId={currentUser.id}
          onSaveQuizCurriculum={handleUpdateQuizMeta}
          onClose={() => {
            setDocxModalQuiz(null);
            setDocxModalSection('ALL');
          }}
        />
      )}

      {downloadsHubOpen && (
        <DownloadsHubModal
          userId={currentUser.id}
          teacherName={currentUser.fullName}
          schoolName={currentUser.schoolName}
          department={currentUser.department}
          gradeLevel={currentUser.gradeLevel}
          quizzes={visibleQuizzes}
          results={results}
          students={students}
          sheetMeta={sheetMeta}
          answerKey={answerKey}
          ecrSheetUrl={ecrSheetUrl}
          ecrScriptUrl={ecrScriptUrl}
          ecrSectionLinks={ecrSectionLinks}
          initialQuizName={downloadsInitQuiz}
          initialSection={downloadsInitSection}
          onOpenMpsDocxModal={(quiz, section) => {
            setDocxModalSection(section || 'ALL');
            setDocxModalQuiz(quiz);
          }}
          onGoToAnswerSheets={() => {
            setSelectedQuiz(null);
            setActiveTab('sheets');
          }}
          onClose={() => setDownloadsHubOpen(false)}
        />
      )}

      {ecrModalQuiz && (
        <EcrSyncModal
          quiz={ecrModalQuiz}
          teacherId={currentUser.id}
          results={results.filter((r) => r.testTitle === ecrModalQuiz.name)}
          activeSectionFilter="ALL"
          initialScriptUrl={ecrScriptUrl}
          initialSectionLinks={ecrSectionLinks}
          onEcrLinksUpdated={(next) => {
            if (next.ecrScriptUrl !== undefined) setEcrScriptUrl(next.ecrScriptUrl);
            if (next.ecrSectionLinks !== undefined) setEcrSectionLinks(next.ecrSectionLinks);
          }}
          onClose={() => setEcrModalQuiz(null)}
        />
      )}

      {/* ── Organized Locked Students Manager Modal ── */}
      {showUnlockModal && (
        <div
          className="modal-backdrop no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Locked Students"
          onClick={() => setShowUnlockModal(false)}
        >
          <div
            className="card"
            style={{ maxWidth: 540, width: '94%', maxHeight: '85vh', overflowY: 'auto', padding: '1.25rem' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Lock size={18} style={{ color: '#dc2626' }} />
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>
                  Locked Students ({lockedSessions.filter((s) => s.status === 'locked').length})
                </h3>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowUnlockModal(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            {(() => {
              const activeLocked = lockedSessions.filter((s) => s.status === 'locked');
              const q = lockSearch.trim().toLowerCase();
              const filtered = activeLocked.filter(
                (s) =>
                  !q ||
                  s.fullName.toLowerCase().includes(q) ||
                  s.studentId.toLowerCase().includes(q) ||
                  s.quizName.toLowerCase().includes(q) ||
                  s.section.toLowerCase().includes(q),
              );

              if (activeLocked.length === 0) {
                return (
                  <p style={{ margin: '1rem 0', textAlign: 'center', color: 'var(--text-muted)' }}>
                    All students have been unlocked.
                  </p>
                );
              }

              // Group by quizName for clean organization when many students are locked
              const byQuiz = new Map<string, { quizId: string; quizName: string; items: LockedStudentSession[] }>();
              for (const item of filtered) {
                const group = byQuiz.get(item.quizId) ?? { quizId: item.quizId, quizName: item.quizName, items: [] };
                group.items.push(item);
                byQuiz.set(item.quizId, group);
              }

              return (
                <>
                  <input
                    className="input"
                    type="search"
                    placeholder="Search student name, ID, section, or exam…"
                    value={lockSearch}
                    onChange={(e) => setLockSearch(e.target.value)}
                    style={{ marginBottom: '0.85rem' }}
                  />

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    {Array.from(byQuiz.values()).map((grp) => (
                      <div key={grp.quizId} style={{ border: '1px solid var(--border)', borderRadius: 12, padding: '0.75rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.6rem', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '0.95rem', color: '#14532d' }}>
                            {grp.quizName} ({grp.items.length})
                          </strong>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => void handleUnlockStudent({ unlockAllQuizId: grp.quizId })}
                          >
                            <Unlock size={13} />
                            <span>Unlock All ({grp.items.length})</span>
                          </button>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                          {grp.items.map((stu) => (
                            <div
                              key={stu.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: '0.6rem',
                                padding: '0.55rem 0.65rem',
                                background: '#fef2f2',
                                border: '1px solid #fecaca',
                                borderRadius: 10,
                              }}
                            >
                              <div style={{ minWidth: 0 }}>
                                <strong style={{ display: 'block', fontSize: '0.9rem', color: '#0f172a' }}>
                                  {stu.fullName}
                                </strong>
                                <span style={{ display: 'block', fontSize: '0.78rem', color: '#475569' }}>
                                  ID: {stu.studentId} • {stu.gradeLevel} {stu.section} •{' '}
                                  {new Date(stu.lockedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              </div>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                style={{ flexShrink: 0 }}
                                onClick={() => void handleUnlockStudent({ sessionId: stu.id })}
                              >
                                <Unlock size={13} />
                                <span>Unlock</span>
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {activeAnnouncement && !announcementDismissed && (
        <AnnouncementModal
          announcement={activeAnnouncement}
          onClose={() => setAnnouncementDismissed(true)}
        />
      )}

      {showNotifPrompt &&
        !showSplash &&
        !showInstallGuide &&
        !showBackupSafety &&
        !(activeAnnouncement && !announcementDismissed) && (
          <NotificationPermissionModal
            onClose={() => {
              try {
                localStorage.setItem('keypop.notifPromptSeen.v1', '1');
              } catch {
                // ignore
              }
              setShowNotifPrompt(false);
            }}
          />
        )}

      {/* ── Required Local Scanned Sheet Save Modal (shows first) ── */}
      {showBackupSafety && (
        <BackupSafetyModal
          userId={currentUser.id}
          userEmail={currentUser.email}
          students={students}
          results={results}
          sheetMeta={sheetMeta}
          answerKey={answerKey}
          quizzes={visibleQuizzes}
          ecrSheetUrl={ecrSheetUrl}
          ecrScriptUrl={ecrScriptUrl}
          ecrSectionLinks={ecrSectionLinks}
          required={backupSafetyRequired}
          onComplete={() => {
            try {
              localStorage.setItem(
                `keypop.backupSafetyDoneAt.v1.${currentUser.id}`,
                new Date().toISOString(),
              );
            } catch {
              // ignore
            }
            setBackupSafetyRequired(false);
            setShowBackupSafety(false);
          }}
          onClose={() => {
            if (!backupSafetyRequired) setShowBackupSafety(false);
          }}
        />
      )}

      {/* ── End-of-School-Year Required Backup & Storage Clean-Up Modal ── */}
      {(() => {
        if (!currentUser || showBackupSafety) return null;
        const nowDate = new Date();
        const month = nowDate.getMonth() + 1;
        const day = nowDate.getDate();
        const currentYear = String(nowDate.getFullYear());
        const isPreGraduationWindow =
          (month === 2 && day >= 15) || (month >= 3 && month <= 5);
        const hasDataForEosyBackup =
          students.length > 0 || results.length > 0 || quizzes.length > 0;
        let doneInStorage = false;
        try {
          doneInStorage = Boolean(
            localStorage.getItem(`keypop.eosyBackupDone.${currentYear}.${currentUser.id}`),
          );
        } catch {
          doneInStorage = false;
        }
        const isEosyDoneThisYear =
          eosyBackupCompletedYear === currentYear || doneInStorage;
        const shouldShowEosy =
          hasDataForEosyBackup &&
          !isEosyDoneThisYear &&
          (isPreGraduationWindow || eosyForceActive) &&
          !eosySnoozed;
        if (!shouldShowEosy) return null;

        const markEosyDone = () => {
          try {
            localStorage.setItem(
              `keypop.eosyBackupDone.${currentYear}.${currentUser.id}`,
              '1',
            );
          } catch {
            // ignore
          }
          if (eosyRePromptTimerRef.current) {
            window.clearTimeout(eosyRePromptTimerRef.current);
            eosyRePromptTimerRef.current = null;
          }
          setEosyBackupCompletedYear(currentYear);
          setEosySnoozed(false);
        };

        return (
          <EndOfYearBackupModal
            userId={currentUser.id}
            userEmail={currentUser.email}
            students={students}
            results={results}
            sheetMeta={sheetMeta}
            answerKey={answerKey}
            quizzes={quizzes}
            ecrSheetUrl={ecrSheetUrl}
            ecrScriptUrl={ecrScriptUrl}
            ecrSectionLinks={ecrSectionLinks}
            onCancelAndRePrompt={() => {
              setEosySnoozed(true);
              if (eosyRePromptTimerRef.current) {
                window.clearTimeout(eosyRePromptTimerRef.current);
              }
              eosyRePromptTimerRef.current = window.setTimeout(() => {
                setEosySnoozed(false);
              }, 20_000);
            }}
            onFinishKeepData={markEosyDone}
            onDeleteOldDataForNextSy={async () => {
              setStudents([]);
              setResults([]);
              setQuizzes([]);
              await pushSync({ students: [], results: [], quizzes: [] });
              markEosyDone();
            }}
          />
        );
      })()}

      {/* ── First-Time Mobile Phone Install Walkthrough Guide (shows once AFTER Save Locally) ── */}
      {!showBackupSafety && showInstallGuide && (
        <InstallWalkthroughModal onDone={dismissInstallGuide} />
      )}
    </div>
  );
}

export default App;

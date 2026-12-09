import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  History,
  ListTodo,
  Lock,
  Moon,
  MoreVertical,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sun,
  Trash2,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import { DriverModal } from './components/DriverModal';
import { FocusStage } from './components/FocusStage';
import { HistoryView } from './components/HistoryView';
import { NewDayModal } from './components/NewDayModal';
import { OnHoldDock } from './components/OnHoldDock';
import { QueueRow } from './components/QueueRow';
import { isDesktopApp, openLogsFolderOnDisk } from './desktop';
import {
  buildDayCsv,
  createEmptyDashboardState,
  createEmptyDayRecord,
  loadDashboardState,
  migrateDrivers,
  migrateHistory,
  saveDashboardState,
  syncDailyLogToDesktop,
} from './storage';
import type {
  ActivityLogEntry,
  DashboardState,
  DayDriverSnapshot,
  DayRecord,
  Driver,
  FilterTab,
  LogEventType,
  SortKey,
  VerificationStatus,
} from './types';
import {
  copyToClipboard,
  formatLiveDateTime,
  getDriverElapsedMs,
  getTodayKey,
  sortDrivers,
} from './utils';

const THEME_STORAGE_KEY = 'driver_eld_theme';

interface ToastState {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

function getInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage errors
  }
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

function makeEventId(): string {
  return `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function createDriverEvent(
  driver: Driver,
  type: LogEventType,
  roundNumber: number,
  timestamp: number,
  extra?: { id?: string; durationMs?: number; note?: string }
): ActivityLogEntry {
  return {
    id: extra?.id ?? makeEventId(),
    timestamp,
    type,
    driverId: driver.id,
    driverName: driver.name,
    truckNumber: driver.truckNumber,
    companyName: driver.companyName,
    dispatchName: driver.dispatchName,
    roundNumber,
    ...(extra?.durationMs && extra.durationMs > 0 ? { durationMs: extra.durationMs } : {}),
    ...(extra?.note ? { note: extra.note } : {}),
  };
}

function withDayHistoryUpdate(
  prev: DashboardState,
  updater: (record: DayRecord) => DayRecord
): Record<string, DayRecord> {
  const existing = prev.history[prev.dayDate] ?? createEmptyDayRecord(prev.dayDate, prev.roundNumber);
  return {
    ...prev.history,
    [prev.dayDate]: updater(existing),
  };
}

function triggerFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function App() {
  const [state, setState] = useState<DashboardState>(() => loadDashboardState());
  const [theme, setTheme] = useState<'light' | 'dark'>(() => getInitialTheme());
  const [now, setNow] = useState<number>(() => Date.now());
  const [viewMode, setViewMode] = useState<'live' | 'history'>('live');

  // Queue filters & sorting
  const [activeTab, setActiveTab] = useState<FilterTab>('queue');
  const [searchQuery, setSearchQuery] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [companyFilter, setCompanyFilter] = useState('all');
  const [dispatchFilter, setDispatchFilter] = useState('all');
  const [sortKey, setSortKey] = useState<SortKey>('smart');

  // Expanded queue row & collapsible verified section
  const [expandedDriverId, setExpandedDriverId] = useState<string | null>(null);
  const [verifiedExpanded, setVerifiedExpanded] = useState(false);

  // Header overflow menu & modals
  const [menuOpen, setMenuOpen] = useState(false);
  const [driverModalOpen, setDriverModalOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState<Driver | null>(null);
  const [newDayModalOpen, setNewDayModalOpen] = useState(false);

  // Copy feedback & toast (supports optional inline action e.g. Swap back)
  const [copiedCell, setCopiedCell] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  // Refs for debounced persistence, desktop diff-sync, and stable callbacks
  const latestStateRef = useRef(state);
  latestStateRef.current = state;
  const lastSyncedRecordRef = useRef<DayRecord | undefined>(undefined);
  const saveTimerRef = useRef<number | null>(null);

  const isDesktop = useMemo(() => isDesktopApp(), []);

  // Sync theme to document root & localStorage
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  // Debounced persistence (300ms) + flush on unload/hide; desktop disk sync only when today's DayRecord changes
  const flushPersistence = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const current = latestStateRef.current;
    saveDashboardState(current);
    const todayRec = current.history[current.dayDate];
    if (todayRec && todayRec !== lastSyncedRecordRef.current) {
      lastSyncedRecordRef.current = todayRec;
      syncDailyLogToDesktop(todayRec);
    }
  }, []);

  useEffect(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(flushPersistence, 300);
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [state, flushPersistence]);

  useEffect(() => {
    const onBeforeUnload = () => flushPersistence();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushPersistence();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      flushPersistence();
    };
  }, [flushPersistence]);

  // Cleanup toast timer on unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Minute-aligned 60s clock tick (all displayed times/durations are minute-granularity)
  useEffect(() => {
    let intervalId: number | null = null;
    const msUntilNextMinute = 60000 - (Date.now() % 60000) + 50;
    const timeoutId = window.setTimeout(() => {
      setNow(Date.now());
      intervalId = window.setInterval(() => setNow(Date.now()), 60000);
    }, msUntilNextMinute);
    return () => {
      window.clearTimeout(timeoutId);
      if (intervalId !== null) window.clearInterval(intervalId);
    };
  }, []);

  // Close overflow menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [menuOpen]);

  // Keyboard shortcuts: "/" to search, "n" to add driver, Escape to close popovers/modals/history
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (driverModalOpen) {
          setDriverModalOpen(false);
          return;
        }
        if (newDayModalOpen) {
          setNewDayModalOpen(false);
          return;
        }
        if (menuOpen) {
          setMenuOpen(false);
          return;
        }
        if (viewMode === 'history') {
          setViewMode('live');
          return;
        }
        setExpandedDriverId(null);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isTyping) return;

      if (e.key === '/' && viewMode === 'live') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'n' && !driverModalOpen && !newDayModalOpen) {
        e.preventDefault();
        setEditingDriver(null);
        setDriverModalOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [driverModalOpen, newDayModalOpen, menuOpen, viewMode]);

  const showToast = useCallback(
    (
      message: string,
      options?: { durationMs?: number; actionLabel?: string; onAction?: () => void }
    ) => {
      setToast({
        message,
        actionLabel: options?.actionLabel,
        onAction: options?.onAction,
      });
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(
        () => setToast(null),
        options?.durationMs ?? 2200
      );
    },
    []
  );

  const handleCopy = useCallback(
    async (value: string, cellKey: string, label?: string) => {
      if (!value) return;
      const ok = await copyToClipboard(value);
      if (ok) {
        setCopiedCell(cellKey);
        window.setTimeout(() => {
          setCopiedCell((prev) => (prev === cellKey ? null : prev));
        }, 1000);
        showToast(`Copied ${label ? `${label}: ` : ''}"${value}"`);
      }
    },
    [showToast]
  );

  // Derived filter lists
  const companies = useMemo(() => {
    const set = new Set(state.drivers.map((d) => d.companyName).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [state.drivers]);

  const dispatches = useMemo(() => {
    const set = new Set(state.drivers.map((d) => d.dispatchName).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [state.drivers]);

  // Tier 1 (Active) and Tier 2 (On Hold, sorted LIFO most-recently-held first)
  const activeDriver = useMemo(
    () => state.drivers.find((d) => d.status === 'active') ?? null,
    [state.drivers]
  );

  const onHoldDrivers = useMemo(
    () =>
      state.drivers
        .filter((d) => d.status === 'on_hold')
        .sort((a, b) => (b.heldAt ?? 0) - (a.heldAt ?? 0)),
    [state.drivers]
  );

  const lastHeldDriver = onHoldDrivers[0] ?? null;

  // Stats for top progress bar & 4 queue pills
  const stats = useMemo(() => {
    let queue = 0;
    let followup = 0;
    let overdue = 0;
    let lockedInQueue = 0;
    let verified = 0;
    for (const d of state.drivers) {
      if (d.status === 'pending' || d.status === 'followup') queue++;
      if (d.status === 'followup') {
        followup++;
        if (d.followUpAt && d.followUpAt <= now) overdue++;
      }
      if (d.status === 'verified') verified++;
      if (d.eldLocked && d.status !== 'active' && d.status !== 'on_hold') {
        lockedInQueue++;
      }
    }
    const total = state.drivers.length;
    const pct = total > 0 ? Math.round((verified / total) * 100) : 0;
    return { total, queue, followup, overdue, locked: lockedInQueue, verified, pct };
  }, [state.drivers, now]);

  // Tier 3 (Quiet Queue — excludes Active & On Hold which are pinned above)
  const visibleQueueDrivers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = state.drivers.filter((d) => {
      if (d.status === 'active' || d.status === 'on_hold') return false;

      if (activeTab === 'followup' && d.status !== 'followup') return false;
      if (activeTab === 'verified' && d.status !== 'verified') return false;
      if (activeTab === 'locked' && !d.eldLocked) return false;

      if (companyFilter !== 'all' && d.companyName !== companyFilter) return false;
      if (dispatchFilter !== 'all' && d.dispatchName !== dispatchFilter) return false;

      if (q) {
        const hay =
          `${d.name} ${d.truckNumber} ${d.companyName} ${d.dispatchName} ${d.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return sortDrivers(filtered, sortKey, 'asc', now);
  }, [state.drivers, activeTab, companyFilter, dispatchFilter, searchQuery, sortKey, now]);

  // Split for grouped queue when on "Queue" tab (Verified stays collapsed at bottom)
  const { pendingAndFollowUpQueue, verifiedQueue } = useMemo(() => {
    if (activeTab !== 'queue') {
      return { pendingAndFollowUpQueue: visibleQueueDrivers, verifiedQueue: [] as Driver[] };
    }
    const waiting: Driver[] = [];
    const verified: Driver[] = [];
    for (const d of visibleQueueDrivers) {
      if (d.status === 'verified') verified.push(d);
      else waiting.push(d);
    }
    return { pendingAndFollowUpQueue: waiting, verifiedQueue: verified };
  }, [visibleQueueDrivers, activeTab]);

  const hasExtraFilters =
    companyFilter !== 'all' || dispatchFilter !== 'all' || sortKey !== 'smart';

  // Atomic Start / Switch (enforces single-active invariant + auto-hold + 5s Swap back undo + clean history)
  const startOrSwitchDriver = useCallback(
    (target: Driver) => {
      if (target.status === 'active') return;

      const ts = Date.now();
      const prevActive = latestStateRef.current.drivers.find((d) => d.status === 'active') ?? null;
      const targetPrevStatus: VerificationStatus = target.status;
      const targetPrevHeldAt = target.heldAt;
      const targetPrevFollowUpAt = target.followUpAt;

      const heldEventId = prevActive ? makeEventId() : null;
      const startedEventId = makeEventId();

      setState((prev) => {
        const currentActive = prev.drivers.find((d) => d.status === 'active') ?? null;
        const newEvents: ActivityLogEntry[] = [];

        if (currentActive) {
          newEvents.push(
            createDriverEvent(currentActive, 'held', prev.roundNumber, ts, {
              id: heldEventId ?? undefined,
              durationMs: getDriverElapsedMs(currentActive, ts),
              note: `Auto-held when switching to ${target.name}`,
            })
          );
        }
        newEvents.push(
          createDriverEvent(target, 'started', prev.roundNumber, ts, { id: startedEventId })
        );

        return {
          ...prev,
          drivers: prev.drivers.map((d) => {
            if (d.id === target.id) {
              return {
                ...d,
                status: 'active',
                sessionStartedAt: ts,
                heldAt: null,
                followUpAt: null,
                returnStatus:
                  d.status === 'verified' ? 'verified' : d.returnStatus ?? 'pending',
              };
            }
            if (d.status === 'active') {
              return {
                ...d,
                status: 'on_hold',
                sessionElapsedMs: getDriverElapsedMs(d, ts),
                sessionStartedAt: null,
                heldAt: ts,
              };
            }
            return d;
          }),
          history: withDayHistoryUpdate(prev, (rec) => ({
            ...rec,
            events: [...rec.events, ...newEvents],
          })),
        };
      });

      setNow(ts);
      setExpandedDriverId((prev) => (prev === target.id ? null : prev));

      if (prevActive) {
        const prevActiveId = prevActive.id;
        const prevActiveName = prevActive.name;
        const targetId = target.id;
        const undoEventIds = new Set<string>(
          [heldEventId, startedEventId].filter((id): id is string => Boolean(id))
        );

        showToast(`Verifying ${target.name} · ${prevActiveName} On Hold`, {
          durationMs: 5000,
          actionLabel: 'Swap back',
          onAction: () => {
            const undoTs = Date.now();
            setState((prev) => ({
              ...prev,
              drivers: prev.drivers.map((d) => {
                if (d.id === prevActiveId) {
                  return {
                    ...d,
                    status: 'active',
                    sessionStartedAt: undoTs,
                    heldAt: null,
                  };
                }
                if (d.id === targetId && d.status === 'active') {
                  if (targetPrevStatus === 'on_hold') {
                    return {
                      ...d,
                      status: 'on_hold',
                      sessionStartedAt: null,
                      heldAt: targetPrevHeldAt ?? undoTs,
                    };
                  }
                  if (targetPrevStatus === 'followup') {
                    return {
                      ...d,
                      status: 'followup',
                      sessionStartedAt: null,
                      followUpAt: targetPrevFollowUpAt,
                    };
                  }
                  return {
                    ...d,
                    status: targetPrevStatus === 'verified' ? 'verified' : 'pending',
                    sessionStartedAt: null,
                    heldAt: null,
                    returnStatus: undefined,
                  };
                }
                return d;
              }),
              history: withDayHistoryUpdate(prev, (rec) => ({
                ...rec,
                events: rec.events.filter((ev) => !undoEventIds.has(ev.id)),
              })),
            }));
            setNow(undoTs);
            setToast(null);
          },
        });
      } else {
        showToast(`Now verifying ${target.name}`);
      }
    },
    [showToast]
  );

  // Verify (works from FocusStage, OnHoldDock quick verify, or QueueRow quick verify)
  const handleVerifyDriver = useCallback(
    (driver: Driver) => {
      const ts = Date.now();
      setState((prev) => {
        const latest = prev.drivers.find((d) => d.id === driver.id) ?? driver;
        const durationMs = getDriverElapsedMs(latest, ts);
        const verifyEvent = createDriverEvent(latest, 'verified', prev.roundNumber, ts, {
          durationMs,
          note: latest.notes || undefined,
        });

        return {
          ...prev,
          drivers: prev.drivers.map((d) =>
            d.id === driver.id
              ? {
                  ...d,
                  status: 'verified',
                  checksToday: d.checksToday + 1,
                  lastCheckedAt: ts,
                  followUpAt: null,
                  sessionStartedAt: null,
                  sessionElapsedMs: 0,
                  heldAt: null,
                  returnStatus: undefined,
                }
              : d
          ),
          history: withDayHistoryUpdate(prev, (rec) => {
            const prevSnap = rec.drivers[latest.id];
            const nextSnap: DayDriverSnapshot = {
              driverId: latest.id,
              name: latest.name,
              truckNumber: latest.truckNumber,
              companyName: latest.companyName,
              dispatchName: latest.dispatchName,
              checksCount: (prevSnap?.checksCount ?? 0) + 1,
              lastCheckedAt: ts,
              totalDurationMs: (prevSnap?.totalDurationMs ?? 0) + durationMs,
              eldLocked: latest.eldLocked,
              notes: latest.notes,
            };
            return {
              ...rec,
              rounds: Math.max(rec.rounds, prev.roundNumber),
              events: [...rec.events, verifyEvent],
              drivers: {
                ...rec.drivers,
                [latest.id]: nextSnap,
              },
            };
          }),
        };
      });
      setNow(ts);
      setExpandedDriverId((prev) => (prev === driver.id ? null : prev));
      showToast(`Verified ${driver.name}`);
    },
    [showToast]
  );

  // Revert a verified driver back to Pending (no duplicate check or history event)
  const handleRevertToPending = useCallback(
    (driver: Driver) => {
      setState((prev) => ({
        ...prev,
        drivers: prev.drivers.map((d) =>
          d.id === driver.id
            ? {
                ...d,
                status: 'pending',
                followUpAt: null,
                sessionStartedAt: null,
                sessionElapsedMs: 0,
                heldAt: null,
                returnStatus: undefined,
              }
            : d
        ),
      }));
      setExpandedDriverId((prev) => (prev === driver.id ? null : prev));
      showToast(`${driver.name} → Pending`);
    },
    [showToast]
  );

  // Manual Hold from FocusStage
  const handleHoldDriver = useCallback(
    (driver: Driver) => {
      const ts = Date.now();
      setState((prev) => {
        const latest = prev.drivers.find((d) => d.id === driver.id) ?? driver;
        const durationMs = getDriverElapsedMs(latest, ts);
        const holdEvent = createDriverEvent(latest, 'held', prev.roundNumber, ts, { durationMs });

        return {
          ...prev,
          drivers: prev.drivers.map((d) =>
            d.id === driver.id
              ? {
                  ...d,
                  status: 'on_hold',
                  sessionElapsedMs: getDriverElapsedMs(d, ts),
                  sessionStartedAt: null,
                  heldAt: ts,
                }
              : d
          ),
          history: withDayHistoryUpdate(prev, (rec) => ({
            ...rec,
            events: [...rec.events, holdEvent],
          })),
        };
      });
      setNow(ts);
      showToast(`${driver.name} placed On Hold`);
    },
    [showToast]
  );

  // Cancel Active session or Dismiss Hold -> reverts cleanly to returnStatus ?? 'pending'
  const handleCancelActive = useCallback(
    (driver: Driver) => {
      const nextStatus = driver.returnStatus ?? 'pending';
      setState((prev) => ({
        ...prev,
        drivers: prev.drivers.map((d) =>
          d.id === driver.id
            ? {
                ...d,
                status: nextStatus,
                sessionStartedAt: null,
                sessionElapsedMs: 0,
                heldAt: null,
                returnStatus: undefined,
              }
            : d
        ),
      }));
      showToast(`${driver.name} → ${nextStatus === 'verified' ? 'Verified' : 'Queue'}`);
    },
    [showToast]
  );

  const handleDismissHold = useCallback(
    (driver: Driver) => {
      handleCancelActive(driver);
    },
    [handleCancelActive]
  );

  const handleToggleEldLock = useCallback(
    (driver: Driver) => {
      const ts = Date.now();
      const next = !driver.eldLocked;
      setState((prev) => {
        const latest = prev.drivers.find((d) => d.id === driver.id) ?? driver;
        const lockEvent = createDriverEvent(
          latest,
          next ? 'eld_locked' : 'eld_unlocked',
          prev.roundNumber,
          ts
        );

        return {
          ...prev,
          drivers: prev.drivers.map((d) =>
            d.id === driver.id ? { ...d, eldLocked: next } : d
          ),
          history: withDayHistoryUpdate(prev, (rec) => {
            const existingSnap = rec.drivers[latest.id];
            return {
              ...rec,
              events: [...rec.events, lockEvent],
              drivers: existingSnap
                ? { ...rec.drivers, [latest.id]: { ...existingSnap, eldLocked: next } }
                : rec.drivers,
            };
          }),
        };
      });
      showToast(next ? `${driver.name}: ELD Locked` : `${driver.name}: ELD Unlocked`);
    },
    [showToast]
  );

  const handleSetFollowUp = useCallback(
    (driverId: string, minutesFromNow: number | null) => {
      const ts = Date.now();
      const followUpAt = minutesFromNow !== null ? ts + minutesFromNow * 60000 : null;
      const timerLabel =
        minutesFromNow !== null
          ? `Recheck in ${minutesFromNow >= 60 ? `${minutesFromNow / 60}h` : `${minutesFromNow}m`}`
          : 'Flagged for follow-up';

      setState((prev) => {
        const latest = prev.drivers.find((d) => d.id === driverId);
        const fuEvent = latest
          ? createDriverEvent(latest, 'followup', prev.roundNumber, ts, { note: timerLabel })
          : null;

        return {
          ...prev,
          drivers: prev.drivers.map((d) =>
            d.id === driverId
              ? {
                  ...d,
                  status: 'followup',
                  followUpAt,
                  sessionElapsedMs:
                    d.status === 'active' ? getDriverElapsedMs(d, ts) : d.sessionElapsedMs,
                  sessionStartedAt: null,
                  heldAt: null,
                }
              : d
          ),
          history: fuEvent
            ? withDayHistoryUpdate(prev, (rec) => ({
                ...rec,
                events: [...rec.events, fuEvent],
              }))
            : prev.history,
        };
      });
      setNow(ts);
      showToast(
        minutesFromNow !== null
          ? `Follow-up in ${minutesFromNow >= 60 ? `${minutesFromNow / 60}h` : `${minutesFromNow}m`}`
          : 'Flagged for Follow-up'
      );
    },
    [showToast]
  );

  const handleClearFollowUp = useCallback(
    (driverId: string) => {
      setState((prev) => ({
        ...prev,
        drivers: prev.drivers.map((d) =>
          d.id === driverId ? { ...d, status: 'pending', followUpAt: null } : d
        ),
      }));
      showToast('Follow-up cleared');
    },
    [showToast]
  );

  const handleSaveNote = useCallback((driverId: string, note: string) => {
    setState((prev) => {
      const existing = prev.drivers.find((d) => d.id === driverId);
      if (!existing || existing.notes === note) return prev;
      return {
        ...prev,
        drivers: prev.drivers.map((d) => (d.id === driverId ? { ...d, notes: note } : d)),
        history: withDayHistoryUpdate(prev, (rec) => {
          const snap = rec.drivers[driverId];
          if (!snap) return rec;
          return {
            ...rec,
            drivers: {
              ...rec.drivers,
              [driverId]: { ...snap, notes: note },
            },
          };
        }),
      };
    });
  }, []);

  const handleToggleExpand = useCallback((driverId: string) => {
    setExpandedDriverId((prev) => (prev === driverId ? null : driverId));
  }, []);

  // CRUD actions
  const handleSaveDriver = useCallback(
    (data: {
      name: string;
      truckNumber: string;
      companyName: string;
      dispatchName: string;
      eldLocked: boolean;
      notes: string;
    }) => {
      if (editingDriver) {
        const ts = Date.now();
        const editingId = editingDriver.id;
        setState((prev) => {
          const prevDriver = prev.drivers.find((d) => d.id === editingId) ?? editingDriver;
          const lockChanged = prevDriver.eldLocked !== data.eldLocked;
          const updatedDriver: Driver = { ...prevDriver, ...data };
          const lockEvent = lockChanged
            ? createDriverEvent(
                updatedDriver,
                data.eldLocked ? 'eld_locked' : 'eld_unlocked',
                prev.roundNumber,
                ts
              )
            : null;

          return {
            ...prev,
            drivers: prev.drivers.map((d) => (d.id === editingId ? updatedDriver : d)),
            history: withDayHistoryUpdate(prev, (rec) => {
              const snap = rec.drivers[editingId];
              const nextEvents = lockEvent ? [...rec.events, lockEvent] : rec.events;
              const nextDrivers = snap
                ? {
                    ...rec.drivers,
                    [editingId]: {
                      ...snap,
                      name: data.name,
                      truckNumber: data.truckNumber,
                      companyName: data.companyName,
                      dispatchName: data.dispatchName,
                      eldLocked: data.eldLocked,
                      notes: data.notes,
                    },
                  }
                : rec.drivers;
              return {
                ...rec,
                events: nextEvents,
                drivers: nextDrivers,
              };
            }),
          };
        });
        showToast(`Updated ${data.name}`);
      } else {
        const newDriver: Driver = {
          id: `drv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          ...data,
          status: 'pending',
          checksToday: 0,
          lastCheckedAt: null,
          followUpAt: null,
          sessionStartedAt: null,
          sessionElapsedMs: 0,
          heldAt: null,
          createdAt: Date.now(),
        };
        setState((prev) => ({
          ...prev,
          drivers: [newDriver, ...prev.drivers],
        }));
        showToast(`Added ${data.name}`);
      }
    },
    [editingDriver, showToast]
  );

  const handleEditDriver = useCallback((driver: Driver) => {
    setEditingDriver(driver);
    setDriverModalOpen(true);
  }, []);

  const handleDeleteDriver = useCallback(
    (driver: Driver) => {
      if (
        !window.confirm(
          `Remove ${driver.name} (Truck #${driver.truckNumber || '—'}) from your dashboard?`
        )
      ) {
        return;
      }
      setState((prev) => ({
        ...prev,
        drivers: prev.drivers.filter((d) => d.id !== driver.id),
      }));
      setExpandedDriverId((prev) => (prev === driver.id ? null : prev));
      showToast(`Removed ${driver.name}`);
    },
    [showToast]
  );

  // New Round: resets only verified -> pending; preserves active, on_hold, followup & checksToday
  const handleStartNewRound = useCallback(() => {
    setMenuOpen(false);
    const current = latestStateRef.current;
    const verifiedCount = current.drivers.filter((d) => d.status === 'verified').length;
    if (verifiedCount === 0) {
      showToast('No verified drivers to reset.');
      return;
    }
    const ts = Date.now();
    const nextRound = current.roundNumber + 1;
    setState((prev) => {
      const roundEvent: ActivityLogEntry = {
        id: makeEventId(),
        timestamp: ts,
        type: 'new_round',
        driverName: 'All Drivers',
        truckNumber: '',
        companyName: '',
        dispatchName: '',
        roundNumber: nextRound,
        note: `Started Round #${nextRound}`,
      };
      return {
        ...prev,
        roundNumber: nextRound,
        drivers: prev.drivers.map((d) =>
          d.status === 'verified' ? { ...d, status: 'pending' } : d
        ),
        history: withDayHistoryUpdate(prev, (rec) => ({
          ...rec,
          rounds: Math.max(rec.rounds, nextRound),
          events: [...rec.events, roundEvent],
        })),
      };
    });
    showToast(`Started Round #${nextRound}`);
  }, [showToast]);

  // New Day: archives previous dayDate in state.history and initializes new todayKey record
  const handleStartNewDay = useCallback(
    ({ clearEldLocks, clearNotes }: { clearEldLocks: boolean; clearNotes: boolean }) => {
      const todayKey = getTodayKey();
      setState((prev) => {
        const preservedHistory: Record<string, DayRecord> = {
          ...prev.history,
        };
        if (!preservedHistory[prev.dayDate]) {
          preservedHistory[prev.dayDate] = createEmptyDayRecord(prev.dayDate, prev.roundNumber);
        }
        if (!preservedHistory[todayKey]) {
          preservedHistory[todayKey] = createEmptyDayRecord(todayKey, 1);
        }

        return {
          roundNumber: 1,
          dayDate: todayKey,
          history: preservedHistory,
          drivers: prev.drivers.map((d) => ({
            ...d,
            status: 'pending',
            checksToday: 0,
            lastCheckedAt: null,
            followUpAt: null,
            sessionStartedAt: null,
            sessionElapsedMs: 0,
            heldAt: null,
            returnStatus: undefined,
            eldLocked: clearEldLocks ? false : d.eldLocked,
            notes: clearNotes ? '' : d.notes,
          })),
        };
      });
      setActiveTab('queue');
      setExpandedDriverId(null);
      setVerifiedExpanded(false);
      setViewMode('live');
      showToast('Started a fresh day');
    },
    [showToast]
  );

  const handleClearAllData = useCallback(() => {
    setMenuOpen(false);
    if (
      !window.confirm(
        'Clear all drivers and history? This will permanently reset the dashboard to an empty state.'
      )
    ) {
      return;
    }
    setState(createEmptyDashboardState());
    setActiveTab('queue');
    setSearchQuery('');
    setCompanyFilter('all');
    setDispatchFilter('all');
    setExpandedDriverId(null);
    setVerifiedExpanded(false);
    setViewMode('live');
    showToast('All data cleared');
  }, [showToast]);

  const handleExportJson = useCallback(() => {
    setMenuOpen(false);
    triggerFileDownload(
      `driver-eld-backup-${getTodayKey()}.json`,
      JSON.stringify(latestStateRef.current, null, 2),
      'application/json'
    );
    showToast('Backup exported');
  }, [showToast]);

  const handleExportDayJson = useCallback(
    (dateKey: string) => {
      const record = latestStateRef.current.history[dateKey];
      if (!record) return;
      triggerFileDownload(
        `driver-eld-log-${dateKey}.json`,
        JSON.stringify(record, null, 2),
        'application/json'
      );
      showToast(`Exported ${dateKey} JSON`);
    },
    [showToast]
  );

  const handleExportDayCsv = useCallback(
    (dateKey: string) => {
      const record = latestStateRef.current.history[dateKey];
      if (!record) return;
      triggerFileDownload(`driver-eld-log-${dateKey}.csv`, buildDayCsv(record), 'text/csv');
      showToast(`Exported ${dateKey} CSV`);
    },
    [showToast]
  );

  const handleOpenLogsFolder = useCallback(() => {
    void openLogsFolderOnDisk();
  }, []);

  const handleCloseHistory = useCallback(() => {
    setViewMode('live');
  }, []);

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<DashboardState>;
        if (Array.isArray(parsed.drivers)) {
          const drivers = migrateDrivers(parsed.drivers);
          const roundNumber =
            typeof parsed.roundNumber === 'number' && parsed.roundNumber >= 1
              ? parsed.roundNumber
              : 1;
          const dayDate =
            typeof parsed.dayDate === 'string' && parsed.dayDate ? parsed.dayDate : getTodayKey();
          const history = migrateHistory(parsed.history, dayDate, roundNumber, drivers);

          setState({
            drivers,
            roundNumber,
            dayDate,
            history,
          });
          showToast(`Imported ${drivers.length} drivers`);
        } else {
          showToast('Invalid backup file');
        }
      } catch {
        showToast('Could not read JSON file');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Search Enter -> 1-keystroke Start / Switch to top matching queue driver
  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && searchQuery.trim().length > 0) {
      const topMatch = pendingAndFollowUpQueue[0] ?? verifiedQueue[0];
      if (topMatch) {
        e.preventDefault();
        startOrSwitchDriver(topMatch);
        setSearchQuery('');
        searchInputRef.current?.blur();
      }
    } else if (e.key === 'Escape') {
      setSearchQuery('');
      searchInputRef.current?.blur();
    }
  };

  const isStaleDay = state.dayDate !== getTodayKey();
  const { dateLabel, timeLabel } = formatLiveDateTime(now);

  const renderQueueRow = (driver: Driver) => (
    <QueueRow
      key={driver.id}
      driver={driver}
      hasActiveDriver={Boolean(activeDriver)}
      now={now}
      copiedCell={copiedCell}
      isExpanded={expandedDriverId === driver.id}
      onToggleExpand={handleToggleExpand}
      onStartOrSwitch={startOrSwitchDriver}
      onQuickVerify={handleVerifyDriver}
      onRevertToPending={handleRevertToPending}
      onSetFollowUp={handleSetFollowUp}
      onClearFollowUp={handleClearFollowUp}
      onToggleEldLock={handleToggleEldLock}
      onSaveNote={handleSaveNote}
      onCopy={handleCopy}
      onEdit={handleEditDriver}
      onDelete={handleDeleteDriver}
    />
  );

  return (
    <div className="side-panel-shell">
      {/* Ultra-Slim Sticky Top Bar */}
      <header className="sticky-chrome">
        <div className="top-bar">
          <div className="top-bar-left">
            <div className="mini-logo" title="Driver ELD Verification">
              <Truck size={16} />
            </div>
            <div
              className="progress-summary"
              title={`${stats.pct}% verified in Round #${state.roundNumber}`}
            >
              <div className="progress-summary-text">
                <strong>
                  {stats.verified}/{stats.total}
                </strong>
                <span className="round-tag">R{state.roundNumber}</span>
              </div>
              <div className="slim-progress-track">
                <div className="slim-progress-fill" style={{ width: `${stats.pct}%` }} />
              </div>
            </div>

            <span className="live-datetime" title="Current local date & time">
              <span className="live-datetime-date">{dateLabel}</span>
              <span className="live-datetime-sep"> · </span>
              <span className="live-datetime-time">{timeLabel}</span>
            </span>

            {isStaleDay && (
              <button
                type="button"
                className="stale-badge"
                onClick={() => setNewDayModalOpen(true)}
                title="New day detected — click to reset"
              >
                New day
              </button>
            )}
          </div>

          <div className="top-bar-right">
            <button
              type="button"
              className={`icon-square-btn ${viewMode === 'history' ? 'active' : ''}`}
              onClick={() => setViewMode((prev) => (prev === 'history' ? 'live' : 'history'))}
              title={viewMode === 'history' ? 'Back to Live Workspace' : 'History & Daily Logs'}
              aria-label="Toggle History & Logs"
            >
              <History size={16} />
            </button>

            <button
              type="button"
              className="btn btn-primary btn-compact"
              onClick={() => {
                setEditingDriver(null);
                setDriverModalOpen(true);
              }}
              title="Add driver (N)"
            >
              <Plus size={15} />
              <span>Add</span>
            </button>

            <div className="menu-wrapper" ref={menuRef}>
              <button
                type="button"
                className={`icon-square-btn ${menuOpen ? 'active' : ''}`}
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-label="More actions"
                title="More actions"
              >
                <MoreVertical size={17} />
              </button>

              {menuOpen && (
                <div className="dropdown-menu" role="menu">
                  <button type="button" className="menu-item" onClick={handleStartNewRound}>
                    <RefreshCw size={14} />
                    <span>New Round (R{state.roundNumber + 1})</span>
                  </button>
                  <button
                    type="button"
                    className="menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      setNewDayModalOpen(true);
                    }}
                  >
                    <RotateCcw size={14} />
                    <span>Start New Day…</span>
                  </button>

                  <div className="menu-divider" />

                  <button
                    type="button"
                    className="menu-item"
                    onClick={() => {
                      setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
                      setMenuOpen(false);
                    }}
                  >
                    {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
                    <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
                  </button>

                  <div className="menu-divider" />

                  <button type="button" className="menu-item" onClick={handleExportJson}>
                    <Download size={14} />
                    <span>Export Backup (JSON)</span>
                  </button>
                  <button
                    type="button"
                    className="menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      fileInputRef.current?.click();
                    }}
                  >
                    <Upload size={14} />
                    <span>Import Backup (JSON)</span>
                  </button>

                  <div className="menu-divider" />

                  <button
                    type="button"
                    className="menu-item is-danger"
                    onClick={handleClearAllData}
                  >
                    <Trash2 size={14} />
                    <span>Clear All Data…</span>
                  </button>
                </div>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json"
              onChange={handleImportJson}
              style={{ display: 'none' }}
            />
          </div>
        </div>
      </header>

      {/* Main Content: Either History View or Live 3-Tier Workspace */}
      <main className="panel-body">
        {viewMode === 'history' ? (
          <HistoryView
            history={state.history}
            todayKey={state.dayDate}
            isDesktop={isDesktop}
            onClose={handleCloseHistory}
            onExportDayJson={handleExportDayJson}
            onExportDayCsv={handleExportDayCsv}
            onOpenLogsFolder={isDesktop ? handleOpenLogsFolder : undefined}
          />
        ) : (
          <div className="workspace-grid">
            <section className="pinned-work-zone" aria-label="Active verification workspace">
              <FocusStage
                driver={activeDriver}
                lastHeldDriver={lastHeldDriver}
                now={now}
                copiedCell={copiedCell}
                onVerify={handleVerifyDriver}
                onHold={handleHoldDriver}
                onSetFollowUp={handleSetFollowUp}
                onToggleEldLock={handleToggleEldLock}
                onSaveNote={handleSaveNote}
                onCancelActive={handleCancelActive}
                onResumeDriver={startOrSwitchDriver}
                onCopy={handleCopy}
                onEdit={handleEditDriver}
                onDelete={handleDeleteDriver}
              />

              <OnHoldDock
                drivers={onHoldDrivers}
                hasActiveDriver={Boolean(activeDriver)}
                now={now}
                copiedCell={copiedCell}
                onSwapOrResume={startOrSwitchDriver}
                onQuickVerify={handleVerifyDriver}
                onDismissHold={handleDismissHold}
                onCopy={handleCopy}
              />
            </section>

            {/* Tier 3: Search, Filters & Quiet Queue */}
            <section className="queue-section" aria-label="Driver queue">
              <div className="queue-controls">
                <div className="search-row">
                  <div className="slim-search">
                    <Search size={15} className="slim-search-icon" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={handleSearchKeyDown}
                      placeholder="Find driver or truck… (/ · Enter to start)"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        className="slim-clear-btn"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear search"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    className={`icon-square-btn ${filtersOpen || hasExtraFilters ? 'active' : ''}`}
                    onClick={() => setFiltersOpen((prev) => !prev)}
                    title="Filter by Company, Dispatch, or Sort"
                    aria-label="Toggle filters"
                  >
                    <SlidersHorizontal size={15} />
                    {hasExtraFilters && <span className="filter-active-dot" />}
                  </button>
                </div>

                {filtersOpen && (
                  <div className="filters-drawer">
                    <select
                      className="mini-select"
                      value={companyFilter}
                      onChange={(e) => setCompanyFilter(e.target.value)}
                      aria-label="Filter by company"
                    >
                      <option value="all">All Companies</option>
                      {companies.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>

                    <select
                      className="mini-select"
                      value={dispatchFilter}
                      onChange={(e) => setDispatchFilter(e.target.value)}
                      aria-label="Filter by dispatch"
                    >
                      <option value="all">All Dispatches</option>
                      {dispatches.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>

                    <select
                      className="mini-select"
                      value={sortKey}
                      onChange={(e) => setSortKey(e.target.value as SortKey)}
                      aria-label="Sort drivers"
                    >
                      <option value="smart">Smart Priority</option>
                      <option value="name">Name (A–Z)</option>
                      <option value="truckNumber">Truck #</option>
                      <option value="companyName">Company</option>
                      <option value="dispatchName">Dispatch</option>
                      <option value="lastCheckedAt">Last Checked</option>
                    </select>

                    {hasExtraFilters && (
                      <button
                        type="button"
                        className="reset-filters-link"
                        onClick={() => {
                          setCompanyFilter('all');
                          setDispatchFilter('all');
                          setSortKey('smart');
                        }}
                      >
                        Reset
                      </button>
                    )}
                  </div>
                )}

                <nav className="pill-bar" aria-label="Queue filters">
                  <button
                    type="button"
                    className={`filter-pill ${activeTab === 'queue' ? 'active' : ''}`}
                    onClick={() => setActiveTab('queue')}
                  >
                    <ListTodo size={13} className="meta-icon" aria-hidden="true" />
                    <span>Queue</span>
                    <span className="pill-count">{stats.queue}</span>
                  </button>

                  <button
                    type="button"
                    className={`filter-pill ${activeTab === 'followup' ? 'active' : ''} ${
                      stats.overdue > 0 ? 'has-overdue' : ''
                    }`}
                    onClick={() => setActiveTab('followup')}
                  >
                    <Clock size={13} className="meta-icon" aria-hidden="true" />
                    <span>Follow-up</span>
                    <span className="pill-count">{stats.followup}</span>
                    {stats.overdue > 0 && (
                      <span className="overdue-dot" title={`${stats.overdue} overdue`} />
                    )}
                  </button>

                  <button
                    type="button"
                    className={`filter-pill ${activeTab === 'locked' ? 'active' : ''}`}
                    onClick={() => setActiveTab('locked')}
                  >
                    <Lock size={13} className="meta-icon" aria-hidden="true" />
                    <span>Locked</span>
                    <span className="pill-count">{stats.locked}</span>
                  </button>

                  <button
                    type="button"
                    className={`filter-pill ${activeTab === 'verified' ? 'active' : ''}`}
                    onClick={() => setActiveTab('verified')}
                  >
                    <CheckCircle2 size={13} className="meta-icon" aria-hidden="true" />
                    <span>Verified</span>
                    <span className="pill-count">{stats.verified}</span>
                  </button>
                </nav>

                {stats.overdue > 0 && activeTab !== 'followup' && (
                  <button
                    type="button"
                    className="compact-overdue-strip"
                    onClick={() => {
                      setActiveTab('followup');
                      setSortKey('smart');
                    }}
                  >
                    <AlertTriangle size={13} />
                    <span>
                      <strong>{stats.overdue} overdue</strong> for follow-up — tap to view
                    </span>
                  </button>
                )}
              </div>

              <div className="queue-list-container">
                {visibleQueueDrivers.length === 0 ? (
                  <div className="empty-box">
                    <span className="stat-tile-icon is-blue" aria-hidden="true">
                      {state.drivers.length === 0 ? (
                        <Truck size={18} />
                      ) : activeTab === 'queue' &&
                        !searchQuery &&
                        !hasExtraFilters &&
                        stats.verified === stats.total &&
                        stats.total > 0 ? (
                        <CheckCircle2 size={18} />
                      ) : (
                        <Search size={18} />
                      )}
                    </span>
                    <p className="empty-title">
                      {state.drivers.length === 0
                        ? 'No drivers yet'
                        : activeTab === 'queue' &&
                          !searchQuery &&
                          !hasExtraFilters &&
                          stats.verified === stats.total &&
                          stats.total > 0
                        ? `All drivers verified for Round #${state.roundNumber}!`
                        : 'No drivers in this view'}
                    </p>
                    <p className="empty-sub">
                      {state.drivers.length === 0
                        ? 'Add your first driver to start verifying.'
                        : searchQuery || hasExtraFilters || activeTab !== 'queue'
                        ? 'Try clearing search or switching tabs.'
                        : activeDriver || onHoldDrivers.length > 0
                        ? 'Everyone else is currently Active or On Hold above.'
                        : 'Start a new round when you are ready for the next pass.'}
                    </p>
                    {state.drivers.length === 0 ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-compact"
                        onClick={() => {
                          setEditingDriver(null);
                          setDriverModalOpen(true);
                        }}
                      >
                        <Plus size={14} />
                        <span>Add Driver</span>
                      </button>
                    ) : searchQuery || hasExtraFilters || activeTab !== 'queue' ? (
                      <button
                        type="button"
                        className="btn btn-secondary btn-compact"
                        onClick={() => {
                          setActiveTab('queue');
                          setSearchQuery('');
                          setCompanyFilter('all');
                          setDispatchFilter('all');
                        }}
                      >
                        Reset Filters
                      </button>
                    ) : (
                      stats.verified > 0 && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-compact"
                          onClick={handleStartNewRound}
                        >
                          Start R{state.roundNumber + 1}
                        </button>
                      )
                    )}
                  </div>
                ) : (
                  <>
                    {pendingAndFollowUpQueue.length > 0 ? (
                      <div className="queue-list">
                        {pendingAndFollowUpQueue.map(renderQueueRow)}
                      </div>
                    ) : (
                      activeTab === 'queue' &&
                      verifiedQueue.length > 0 &&
                      !activeDriver &&
                      onHoldDrivers.length === 0 && (
                        <div className="all-done-banner">
                          <CheckCircle2 size={17} />
                          <span>All drivers verified for Round #{state.roundNumber}!</span>
                          <button
                            type="button"
                            className="btn btn-xs btn-secondary"
                            onClick={handleStartNewRound}
                          >
                            Start R{state.roundNumber + 1}
                          </button>
                        </div>
                      )
                    )}

                    {activeTab === 'queue' && verifiedQueue.length > 0 && (
                      <section className="verified-section">
                        <button
                          type="button"
                          className="verified-toggle-header"
                          onClick={() => setVerifiedExpanded((prev) => !prev)}
                          aria-expanded={verifiedExpanded || searchQuery.trim().length > 0}
                        >
                          <div className="verified-toggle-left">
                            {verifiedExpanded || searchQuery.trim().length > 0 ? (
                              <ChevronDown size={15} />
                            ) : (
                              <ChevronRight size={15} />
                            )}
                            <span>Verified</span>
                            <span className="verified-count-pill">{verifiedQueue.length}</span>
                          </div>
                          <span className="verified-toggle-hint">
                            {verifiedExpanded || searchQuery.trim().length > 0 ? 'Hide' : 'Show'}
                          </span>
                        </button>

                        {(verifiedExpanded || searchQuery.trim().length > 0) && (
                          <div className="queue-list verified-list">
                            {verifiedQueue.map(renderQueueRow)}
                          </div>
                        )}
                      </section>
                    )}
                  </>
                )}
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Modals */}
      <DriverModal
        isOpen={driverModalOpen}
        editingDriver={editingDriver}
        existingCompanies={companies}
        existingDispatches={dispatches}
        onClose={() => setDriverModalOpen(false)}
        onSave={handleSaveDriver}
      />

      <NewDayModal
        isOpen={newDayModalOpen}
        onClose={() => setNewDayModalOpen(false)}
        onConfirm={handleStartNewDay}
      />

      {/* Compact Toast (with optional inline Swap back action) */}
      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <Check size={13} />
          <span className="toast-msg">{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              className="toast-action-btn"
              onClick={toast.onAction}
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default App;

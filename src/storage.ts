import { writeDailyLogToDisk } from './desktop';
import type {
  ActivityLogEntry,
  DashboardState,
  DayDriverSnapshot,
  DayRecord,
  Driver,
  LogEventType,
  VerificationStatus,
} from './types';
import { formatDuration, formatTime, getDateKeyOffset, getTodayKey } from './utils';

const STORAGE_KEY = 'driver_eld_dashboard_v1';
const MAX_LOCAL_HISTORY_DAYS = 60;

const VALID_STATUSES: ReadonlySet<VerificationStatus> = new Set([
  'active',
  'on_hold',
  'followup',
  'pending',
  'verified',
]);

const EVENT_LABELS: Record<LogEventType, string> = {
  verified: 'Verified',
  started: 'Started',
  held: 'On Hold',
  followup: 'Follow-up',
  eld_locked: 'ELD Locked',
  eld_unlocked: 'ELD Unlocked',
  new_round: 'New Round',
};

export function createEmptyDayRecord(dateKey: string, rounds = 1): DayRecord {
  return {
    dateKey,
    rounds: Math.max(1, rounds),
    events: [],
    drivers: {},
  };
}

export function migrateDriver(raw: Partial<Driver>): Driver {
  const status: VerificationStatus =
    raw.status && VALID_STATUSES.has(raw.status) ? raw.status : 'pending';

  return {
    id:
      typeof raw.id === 'string' && raw.id
        ? raw.id
        : `drv-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: typeof raw.name === 'string' ? raw.name : 'Unnamed Driver',
    truckNumber: typeof raw.truckNumber === 'string' ? raw.truckNumber : '',
    companyName: typeof raw.companyName === 'string' ? raw.companyName : '',
    dispatchName: typeof raw.dispatchName === 'string' ? raw.dispatchName : '',
    status,
    eldLocked: Boolean(raw.eldLocked),
    checksToday:
      typeof raw.checksToday === 'number' && raw.checksToday >= 0 ? raw.checksToday : 0,
    lastCheckedAt: typeof raw.lastCheckedAt === 'number' ? raw.lastCheckedAt : null,
    followUpAt: typeof raw.followUpAt === 'number' ? raw.followUpAt : null,
    sessionStartedAt: typeof raw.sessionStartedAt === 'number' ? raw.sessionStartedAt : null,
    sessionElapsedMs:
      typeof raw.sessionElapsedMs === 'number' && raw.sessionElapsedMs >= 0
        ? raw.sessionElapsedMs
        : 0,
    heldAt: typeof raw.heldAt === 'number' ? raw.heldAt : null,
    returnStatus:
      raw.returnStatus === 'pending' || raw.returnStatus === 'verified'
        ? raw.returnStatus
        : undefined,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
  };
}

export function migrateDrivers(rawDrivers: Partial<Driver>[]): Driver[] {
  let seenActive = false;
  return rawDrivers.map((raw) => {
    const d = migrateDriver(raw);
    if (d.status === 'active') {
      if (seenActive) {
        // Enforce single-active invariant on migrated/imported data
        return {
          ...d,
          status: 'on_hold' as const,
          sessionStartedAt: null,
          heldAt: d.heldAt ?? Date.now(),
        };
      }
      seenActive = true;
      if (!d.sessionStartedAt) {
        return { ...d, sessionStartedAt: Date.now() };
      }
    }
    return d;
  });
}

export function migrateHistory(
  rawHistory: unknown,
  dayDate: string,
  roundNumber: number,
  drivers: Driver[]
): Record<string, DayRecord> {
  const result: Record<string, DayRecord> = {};

  if (rawHistory && typeof rawHistory === 'object' && !Array.isArray(rawHistory)) {
    for (const [key, val] of Object.entries(rawHistory as Record<string, unknown>)) {
      if (!val || typeof val !== 'object') continue;
      const rec = val as Partial<DayRecord>;
      result[key] = {
        dateKey: typeof rec.dateKey === 'string' ? rec.dateKey : key,
        rounds: typeof rec.rounds === 'number' && rec.rounds >= 1 ? rec.rounds : 1,
        events: Array.isArray(rec.events) ? rec.events : [],
        drivers:
          rec.drivers && typeof rec.drivers === 'object' && !Array.isArray(rec.drivers)
            ? (rec.drivers as Record<string, DayDriverSnapshot>)
            : {},
      };
    }
  }

  if (!result[dayDate]) {
    const todayRec = createEmptyDayRecord(dayDate, roundNumber);
    for (const d of drivers) {
      if (d.checksToday > 0) {
        todayRec.drivers[d.id] = {
          driverId: d.id,
          name: d.name,
          truckNumber: d.truckNumber,
          companyName: d.companyName,
          dispatchName: d.dispatchName,
          checksCount: d.checksToday,
          lastCheckedAt: d.lastCheckedAt,
          totalDurationMs: 0,
          eldLocked: d.eldLocked,
          notes: d.notes,
        };
      }
    }
    result[dayDate] = todayRec;
  }

  return result;
}

export function pruneHistoryForStorage(
  history: Record<string, DayRecord>,
  keepDateKey: string,
  maxDays = MAX_LOCAL_HISTORY_DAYS
): Record<string, DayRecord> {
  const keys = Object.keys(history);
  if (keys.length <= maxDays) return history;

  const sortedDesc = keys.sort((a, b) => b.localeCompare(a));
  const keptKeys = new Set(sortedDesc.slice(0, maxDays));
  if (history[keepDateKey]) keptKeys.add(keepDateKey);

  const pruned: Record<string, DayRecord> = {};
  for (const key of keptKeys) {
    pruned[key] = history[key];
  }
  return pruned;
}

export function createSampleDrivers(): Driver[] {
  const now = Date.now();
  return [
    {
      id: 'sample-1',
      name: 'David Kowalski',
      truckNumber: '119',
      companyName: 'Apex Freight LLC',
      dispatchName: 'Elena',
      status: 'active',
      eldLocked: false,
      checksToday: 0,
      lastCheckedAt: null,
      followUpAt: null,
      sessionStartedAt: now - 38 * 60000,
      sessionElapsedMs: 0,
      heldAt: null,
      returnStatus: 'pending',
      notes: 'Reviewing HOS cycle recap and fuel receipts from Chicago to Dallas.',
      createdAt: now - 5 * 86400000,
    },
    {
      id: 'sample-2',
      name: 'Carlos Ramirez',
      truckNumber: '708',
      companyName: 'NorthStar Logistics',
      dispatchName: 'Mike',
      status: 'on_hold',
      eldLocked: true,
      checksToday: 1,
      lastCheckedAt: now - 95 * 60000,
      followUpAt: null,
      sessionStartedAt: null,
      sessionElapsedMs: 22 * 60000,
      heldAt: now - 14 * 60000,
      returnStatus: 'pending',
      notes: 'Paused mid-check when David called. ELD locked while driving.',
      createdAt: now - 4 * 86400000,
    },
    {
      id: 'sample-3',
      name: 'Marcus Vance',
      truckNumber: '412',
      companyName: 'Apex Freight LLC',
      dispatchName: 'Elena',
      status: 'followup',
      eldLocked: false,
      checksToday: 1,
      lastCheckedAt: now - 48 * 60000,
      followUpAt: now - 6 * 60000, // Overdue 6m
      sessionStartedAt: null,
      sessionElapsedMs: 0,
      heldAt: null,
      notes: 'Waiting on driver to switch to Off-Duty after unloading in Dallas.',
      createdAt: now - 3 * 86400000,
    },
    {
      id: 'sample-4',
      name: 'Tariq Hassan',
      truckNumber: '524',
      companyName: 'Summit Express',
      dispatchName: 'Sarah',
      status: 'pending',
      eldLocked: true,
      checksToday: 0,
      lastCheckedAt: null,
      followUpAt: null,
      sessionStartedAt: null,
      sessionElapsedMs: 0,
      heldAt: null,
      notes: 'ELD profile locked by safety admin until inspection clears.',
      createdAt: now - 2 * 86400000,
    },
    {
      id: 'sample-5',
      name: 'Bogdan Petrov',
      truckNumber: '305',
      companyName: 'NorthStar Logistics',
      dispatchName: 'Mike',
      status: 'verified',
      eldLocked: false,
      checksToday: 2,
      lastCheckedAt: now - 14 * 60000,
      followUpAt: null,
      sessionStartedAt: null,
      sessionElapsedMs: 0,
      heldAt: null,
      notes: 'All logs certified and clean.',
      createdAt: now - 1 * 86400000,
    },
  ];
}

function createSampleHistory(todayKey: string, drivers: Driver[]): Record<string, DayRecord> {
  const now = Date.now();
  const yesterdayKey = getDateKeyOffset(-1);
  const yBase = now - 86400000;

  const todayEvents: ActivityLogEntry[] = [
    {
      id: 'evt-today-1',
      timestamp: now - 95 * 60000,
      type: 'verified',
      driverId: 'sample-2',
      driverName: 'Carlos Ramirez',
      truckNumber: '708',
      companyName: 'NorthStar Logistics',
      dispatchName: 'Mike',
      roundNumber: 1,
      durationMs: 42 * 60000,
      note: 'Morning pass complete.',
    },
    {
      id: 'evt-today-2',
      timestamp: now - 48 * 60000,
      type: 'verified',
      driverId: 'sample-3',
      driverName: 'Marcus Vance',
      truckNumber: '412',
      companyName: 'Apex Freight LLC',
      dispatchName: 'Elena',
      roundNumber: 1,
      durationMs: 31 * 60000,
    },
    {
      id: 'evt-today-3',
      timestamp: now - 38 * 60000,
      type: 'started',
      driverId: 'sample-1',
      driverName: 'David Kowalski',
      truckNumber: '119',
      companyName: 'Apex Freight LLC',
      dispatchName: 'Elena',
      roundNumber: 1,
    },
    {
      id: 'evt-today-4',
      timestamp: now - 14 * 60000,
      type: 'verified',
      driverId: 'sample-5',
      driverName: 'Bogdan Petrov',
      truckNumber: '305',
      companyName: 'NorthStar Logistics',
      dispatchName: 'Mike',
      roundNumber: 1,
      durationMs: 26 * 60000,
      note: 'All logs certified and clean.',
    },
  ];

  const todayDrivers: Record<string, DayDriverSnapshot> = {};
  for (const d of drivers) {
    if (d.checksToday > 0) {
      todayDrivers[d.id] = {
        driverId: d.id,
        name: d.name,
        truckNumber: d.truckNumber,
        companyName: d.companyName,
        dispatchName: d.dispatchName,
        checksCount: d.checksToday,
        lastCheckedAt: d.lastCheckedAt,
        totalDurationMs:
          d.id === 'sample-5' ? 54 * 60000 : d.id === 'sample-2' ? 42 * 60000 : 31 * 60000,
        eldLocked: d.eldLocked,
        notes: d.notes,
      };
    }
  }

  const yesterdayRecord: DayRecord = {
    dateKey: yesterdayKey,
    rounds: 2,
    drivers: {
      'sample-1': {
        driverId: 'sample-1',
        name: 'David Kowalski',
        truckNumber: '119',
        companyName: 'Apex Freight LLC',
        dispatchName: 'Elena',
        checksCount: 2,
        lastCheckedAt: yBase - 45 * 60000,
        totalDurationMs: 88 * 60000,
        eldLocked: false,
        notes: 'Certified both morning and afternoon logs cleanly.',
      },
      'sample-2': {
        driverId: 'sample-2',
        name: 'Carlos Ramirez',
        truckNumber: '708',
        companyName: 'NorthStar Logistics',
        dispatchName: 'Mike',
        checksCount: 2,
        lastCheckedAt: yBase - 110 * 60000,
        totalDurationMs: 74 * 60000,
        eldLocked: false,
        notes: 'Cleared unassigned driving segment from I-35.',
      },
      'sample-3': {
        driverId: 'sample-3',
        name: 'Marcus Vance',
        truckNumber: '412',
        companyName: 'Apex Freight LLC',
        dispatchName: 'Elena',
        checksCount: 1,
        lastCheckedAt: yBase - 190 * 60000,
        totalDurationMs: 49 * 60000,
        eldLocked: false,
        notes: '30-min break verified before Laredo delivery.',
      },
      'sample-5': {
        driverId: 'sample-5',
        name: 'Bogdan Petrov',
        truckNumber: '305',
        companyName: 'NorthStar Logistics',
        dispatchName: 'Mike',
        checksCount: 1,
        lastCheckedAt: yBase - 240 * 60000,
        totalDurationMs: 36 * 60000,
        eldLocked: false,
        notes: 'No HOS violations.',
      },
    },
    events: [
      {
        id: 'evt-y-1',
        timestamp: yBase - 240 * 60000,
        type: 'verified',
        driverId: 'sample-5',
        driverName: 'Bogdan Petrov',
        truckNumber: '305',
        companyName: 'NorthStar Logistics',
        dispatchName: 'Mike',
        roundNumber: 1,
        durationMs: 36 * 60000,
        note: 'No HOS violations.',
      },
      {
        id: 'evt-y-2',
        timestamp: yBase - 190 * 60000,
        type: 'verified',
        driverId: 'sample-3',
        driverName: 'Marcus Vance',
        truckNumber: '412',
        companyName: 'Apex Freight LLC',
        dispatchName: 'Elena',
        roundNumber: 1,
        durationMs: 49 * 60000,
      },
      {
        id: 'evt-y-3',
        timestamp: yBase - 140 * 60000,
        type: 'new_round',
        driverName: 'All Drivers',
        truckNumber: '',
        companyName: '',
        dispatchName: '',
        roundNumber: 2,
        note: 'Started Round #2',
      },
      {
        id: 'evt-y-4',
        timestamp: yBase - 110 * 60000,
        type: 'verified',
        driverId: 'sample-2',
        driverName: 'Carlos Ramirez',
        truckNumber: '708',
        companyName: 'NorthStar Logistics',
        dispatchName: 'Mike',
        roundNumber: 2,
        durationMs: 39 * 60000,
        note: 'Cleared unassigned driving segment from I-35.',
      },
      {
        id: 'evt-y-5',
        timestamp: yBase - 45 * 60000,
        type: 'verified',
        driverId: 'sample-1',
        driverName: 'David Kowalski',
        truckNumber: '119',
        companyName: 'Apex Freight LLC',
        dispatchName: 'Elena',
        roundNumber: 2,
        durationMs: 46 * 60000,
        note: 'Certified both morning and afternoon logs cleanly.',
      },
    ],
  };

  return {
    [todayKey]: {
      dateKey: todayKey,
      rounds: 1,
      events: todayEvents,
      drivers: todayDrivers,
    },
    [yesterdayKey]: yesterdayRecord,
  };
}

export function buildDayTextLog(record: DayRecord): string {
  const driverList = Object.values(record.drivers).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  const totalChecks = driverList.reduce((acc, d) => acc + d.checksCount, 0);
  const totalDurationMs = driverList.reduce((acc, d) => acc + d.totalDurationMs, 0);

  const lines: string[] = [
    `Driver ELD Verification Log — ${record.dateKey}`,
    `==============================================`,
    `Drivers Checked: ${driverList.length} | Total Checks: ${totalChecks} | Rounds: ${record.rounds} | Time Tracked: ${
      totalDurationMs > 0 ? formatDuration(totalDurationMs) : '0m'
    }`,
    '',
    'DRIVERS SUMMARY',
    '---------------',
  ];

  if (driverList.length === 0) {
    lines.push('No drivers verified on this date.');
  } else {
    for (const d of driverList) {
      const truck = d.truckNumber ? ` (#${d.truckNumber})` : '';
      const meta = [d.companyName, d.dispatchName ? `Dispatch: ${d.dispatchName}` : '']
        .filter(Boolean)
        .join(' · ');
      const dur = d.totalDurationMs > 0 ? ` · ${formatDuration(d.totalDurationMs)}` : '';
      const lock = d.eldLocked ? ' [ELD LOCKED]' : '';
      lines.push(
        `- ${d.name}${truck}${lock} — ${d.checksCount}x (last ${formatTime(d.lastCheckedAt)}${dur})`
      );
      if (meta) lines.push(`  ${meta}`);
      if (d.notes) lines.push(`  Note: ${d.notes}`);
    }
  }

  lines.push('', 'ACTIVITY TIMELINE', '-----------------');

  if (record.events.length === 0) {
    lines.push('No events recorded.');
  } else {
    const sortedEvents = [...record.events].sort((a, b) => a.timestamp - b.timestamp);
    for (const ev of sortedEvents) {
      const label = EVENT_LABELS[ev.type] ?? ev.type;
      const truck = ev.truckNumber ? ` (#${ev.truckNumber})` : '';
      const dur = ev.durationMs && ev.durationMs > 0 ? ` [${formatDuration(ev.durationMs)}]` : '';
      const note = ev.note ? ` — ${ev.note}` : '';
      lines.push(
        `[${formatTime(ev.timestamp)}] R${ev.roundNumber} ${label}: ${ev.driverName}${truck}${dur}${note}`
      );
    }
  }

  return lines.join('\n') + '\n';
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function buildDayCsv(record: DayRecord): string {
  const header = [
    'Date',
    'Time',
    'Event',
    'Driver',
    'Truck #',
    'Company',
    'Dispatch',
    'Round',
    'Duration',
    'Note',
  ];

  const sortedEvents = [...record.events].sort((a, b) => a.timestamp - b.timestamp);
  const rows = sortedEvents.map((ev) =>
    [
      record.dateKey,
      formatTime(ev.timestamp),
      EVENT_LABELS[ev.type] ?? ev.type,
      ev.driverName,
      ev.truckNumber,
      ev.companyName,
      ev.dispatchName,
      `R${ev.roundNumber}`,
      ev.durationMs && ev.durationMs > 0 ? formatDuration(ev.durationMs) : '',
      ev.note ?? '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [header.join(','), ...rows].join('\n') + '\n';
}

export function syncDailyLogToDesktop(record: DayRecord | undefined): void {
  if (!record) return;
  void writeDailyLogToDisk(record.dateKey, record, buildDayTextLog(record));
}

export function loadDashboardState(): DashboardState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DashboardState>;
      if (Array.isArray(parsed.drivers)) {
        const drivers = migrateDrivers(parsed.drivers);
        const roundNumber =
          typeof parsed.roundNumber === 'number' && parsed.roundNumber >= 1
            ? parsed.roundNumber
            : 1;
        const dayDate =
          typeof parsed.dayDate === 'string' && parsed.dayDate ? parsed.dayDate : getTodayKey();
        const history = migrateHistory(parsed.history, dayDate, roundNumber, drivers);
        return {
          drivers,
          roundNumber,
          dayDate,
          history,
        };
      }
    }
  } catch {
    // Ignore corrupted storage
  }
  const todayKey = getTodayKey();
  const sampleDrivers = createSampleDrivers();
  return {
    drivers: sampleDrivers,
    roundNumber: 1,
    dayDate: todayKey,
    history: createSampleHistory(todayKey, sampleDrivers),
  };
}

export function saveDashboardState(state: DashboardState): void {
  try {
    const toStore: DashboardState = {
      ...state,
      history: pruneHistoryForStorage(state.history, state.dayDate),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(toStore));
  } catch {
    // Ignore storage quota errors
  }
}

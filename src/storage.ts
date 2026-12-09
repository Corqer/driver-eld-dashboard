import { writeDailyLogToDisk } from './desktop';
import type {
  DashboardState,
  DayDriverSnapshot,
  DayRecord,
  Driver,
  LogEventType,
  VerificationStatus,
} from './types';
import { formatDuration, formatTime, getTodayKey } from './utils';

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

export function createEmptyDashboardState(): DashboardState {
  const todayKey = getTodayKey();
  return {
    drivers: [],
    roundNumber: 1,
    dayDate: todayKey,
    history: {
      [todayKey]: createEmptyDayRecord(todayKey, 1),
    },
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
  return createEmptyDashboardState();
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

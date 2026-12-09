export type VerificationStatus = 'active' | 'on_hold' | 'followup' | 'pending' | 'verified';

export interface Driver {
  id: string;
  name: string;
  truckNumber: string;
  companyName: string;
  dispatchName: string;
  status: VerificationStatus;
  eldLocked: boolean;
  checksToday: number;
  lastCheckedAt: number | null;
  followUpAt: number | null;
  sessionStartedAt: number | null;
  sessionElapsedMs: number;
  heldAt: number | null;
  returnStatus?: 'pending' | 'verified';
  notes: string;
  createdAt: number;
}

export type FilterTab = 'queue' | 'followup' | 'locked' | 'verified';

export type SortKey =
  | 'smart'
  | 'name'
  | 'truckNumber'
  | 'companyName'
  | 'dispatchName'
  | 'lastCheckedAt';

export type LogEventType =
  | 'verified'
  | 'started'
  | 'held'
  | 'followup'
  | 'eld_locked'
  | 'eld_unlocked'
  | 'new_round';

export interface ActivityLogEntry {
  id: string;
  timestamp: number;
  type: LogEventType;
  driverId?: string;
  driverName: string;
  truckNumber: string;
  companyName: string;
  dispatchName: string;
  roundNumber: number;
  durationMs?: number;
  note?: string;
}

export interface DayDriverSnapshot {
  driverId: string;
  name: string;
  truckNumber: string;
  companyName: string;
  dispatchName: string;
  checksCount: number;
  lastCheckedAt: number | null;
  totalDurationMs: number;
  eldLocked: boolean;
  notes: string;
}

export interface DayRecord {
  dateKey: string; // YYYY-MM-DD
  rounds: number;
  events: ActivityLogEntry[];
  drivers: Record<string, DayDriverSnapshot>;
}

export interface DashboardState {
  drivers: Driver[];
  roundNumber: number;
  dayDate: string; // YYYY-MM-DD
  history: Record<string, DayRecord>;
}

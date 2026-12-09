import type { Driver, SortKey } from './types';

export function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayKey(): string {
  return formatDateKey(new Date());
}

export function getDateKeyOffset(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return formatDateKey(d);
}

function parseDateKeyLocal(dateKey: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return new Date(year, month - 1, day);
}

export function formatTime(ts: number | null): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatLiveDateTime(now: number): { dateLabel: string; timeLabel: string } {
  const d = new Date(now);
  const dateLabel = d.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const timeLabel = d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  return { dateLabel, timeLabel };
}

export function formatHistoryDateLabel(dateKey: string, todayKey: string): string {
  const target = parseDateKeyLocal(dateKey);
  const today = parseDateKeyLocal(todayKey);
  if (!target) return dateKey;

  const shortMonthDay = target.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
  });

  if (dateKey === todayKey) {
    return `Today · ${shortMonthDay}`;
  }

  if (today) {
    const diffDays = Math.round((today.getTime() - target.getTime()) / 86400000);
    if (diffDays === 1) {
      return `Yesterday · ${shortMonthDay}`;
    }
  }

  return target.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function getDriverElapsedMs(driver: Driver, now: number): number {
  const base = Math.max(0, driver.sessionElapsedMs || 0);
  if (driver.status === 'active' && driver.sessionStartedAt) {
    return base + Math.max(0, now - driver.sessionStartedAt);
  }
  return base;
}

export function formatDuration(ms: number): string {
  const safeMs = Math.max(0, ms);
  const totalMin = Math.floor(safeMs / 60000);
  if (totalMin < 1) return '<1m';
  if (totalMin < 60) return `${totalMin}m`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function formatFollowUpBadge(
  followUpAt: number | null,
  now: number
): { label: string; isOverdue: boolean; isSoon: boolean } | null {
  if (!followUpAt) return null;
  const diffMs = followUpAt - now;
  const absMin = Math.round(Math.abs(diffMs) / 60000);

  if (diffMs <= 0) {
    if (absMin < 1) return { label: 'Due now', isOverdue: true, isSoon: false };
    if (absMin < 60) return { label: `Overdue ${absMin}m`, isOverdue: true, isSoon: false };
    const h = Math.floor(absMin / 60);
    const m = absMin % 60;
    return {
      label: m > 0 ? `Overdue ${h}h ${m}m` : `Overdue ${h}h`,
      isOverdue: true,
      isSoon: false,
    };
  }

  if (absMin < 1) return { label: 'In <1m', isOverdue: false, isSoon: true };
  if (absMin < 60) {
    return { label: `In ${absMin}m`, isOverdue: false, isSoon: absMin <= 10 };
  }
  const h = Math.floor(absMin / 60);
  const m = absMin % 60;
  return {
    label: m > 0 ? `In ${h}h ${m}m` : `In ${h}h`,
    isOverdue: false,
    isSoon: false,
  };
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function formatDriverSummary(driver: Driver): string {
  const parts = [
    driver.name,
    driver.truckNumber ? `Truck #${driver.truckNumber}` : null,
    driver.companyName || null,
    driver.dispatchName ? `Dispatch: ${driver.dispatchName}` : null,
  ].filter(Boolean);
  return parts.join(' | ');
}

function getSmartRank(driver: Driver, now: number): [number, number] {
  if (driver.status === 'active') {
    return [-2, driver.sessionStartedAt ?? driver.createdAt];
  }
  if (driver.status === 'on_hold') {
    // Most recently held first
    return [-1, -(driver.heldAt ?? 0)];
  }
  if (driver.status === 'followup') {
    if (driver.followUpAt && driver.followUpAt <= now) {
      // Overdue follow-ups first, most overdue at the top
      return [0, driver.followUpAt];
    }
    if (driver.followUpAt) {
      // Upcoming timed follow-ups next, soonest first
      return [1, driver.followUpAt];
    }
    // Untimed follow-ups
    return [2, driver.createdAt];
  }
  if (driver.status === 'pending') {
    return [3, driver.createdAt];
  }
  // Verified last, most recently checked first
  return [4, -(driver.lastCheckedAt ?? 0)];
}

export function sortDrivers(
  drivers: Driver[],
  sortKey: SortKey,
  sortDir: 'asc' | 'desc',
  now: number
): Driver[] {
  const list = [...drivers];
  const dir = sortDir === 'asc' ? 1 : -1;

  if (sortKey === 'smart') {
    return list.sort((a, b) => {
      const [ra, ta] = getSmartRank(a, now);
      const [rb, tb] = getSmartRank(b, now);
      if (ra !== rb) return ra - rb;
      if (ta !== tb) return ta - tb;
      return a.name.localeCompare(b.name);
    });
  }

  return list.sort((a, b) => {
    if (sortKey === 'lastCheckedAt') {
      return ((a.lastCheckedAt ?? 0) - (b.lastCheckedAt ?? 0)) * dir;
    }
    return a[sortKey].localeCompare(b[sortKey], undefined, { numeric: true }) * dir;
  });
}

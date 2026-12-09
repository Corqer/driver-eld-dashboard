import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileSpreadsheet,
  FolderOpen,
  Headset,
  History,
  Lock,
  Pause,
  Play,
  RefreshCw,
  StickyNote,
  Timer,
  Truck,
  Unlock,
  Users,
} from 'lucide-react';
import type { ActivityLogEntry, DayDriverSnapshot, DayRecord, LogEventType } from '../types';
import { formatDuration, formatHistoryDateLabel, formatTime } from '../utils';

export interface HistoryViewProps {
  history: Record<string, DayRecord>;
  todayKey: string;
  isDesktop: boolean;
  onClose: () => void;
  onExportDayJson: (dateKey: string) => void;
  onExportDayCsv: (dateKey: string) => void;
  onOpenLogsFolder?: () => void;
}

type HistorySubView = 'drivers' | 'timeline';

function getEventMeta(type: LogEventType): {
  label: string;
  toneClass: string;
  icon: React.ReactNode;
} {
  switch (type) {
    case 'verified':
      return { label: 'Verified', toneClass: 'ev-verified', icon: <Check size={13} strokeWidth={2.75} /> };
    case 'started':
      return { label: 'Started', toneClass: 'ev-started', icon: <Play size={12} fill="currentColor" /> };
    case 'held':
      return { label: 'On Hold', toneClass: 'ev-held', icon: <Pause size={12} /> };
    case 'followup':
      return { label: 'Follow-up', toneClass: 'ev-followup', icon: <Clock size={12} /> };
    case 'eld_locked':
      return { label: 'ELD Locked', toneClass: 'ev-locked', icon: <Lock size={12} /> };
    case 'eld_unlocked':
      return { label: 'ELD Unlocked', toneClass: 'ev-neutral', icon: <Unlock size={12} /> };
    case 'new_round':
      return { label: 'New Round', toneClass: 'ev-neutral', icon: <RefreshCw size={12} /> };
  }
}

function getDayChecksCount(record: DayRecord): number {
  return Object.values(record.drivers).reduce((acc, d) => acc + d.checksCount, 0);
}

const HistoryViewInner: React.FC<HistoryViewProps> = ({
  history,
  todayKey,
  isDesktop,
  onClose,
  onExportDayJson,
  onExportDayCsv,
  onOpenLogsFolder,
}) => {
  const sortedDateKeys = useMemo(
    () => Object.keys(history).sort((a, b) => b.localeCompare(a)),
    [history]
  );

  const [selectedDateKey, setSelectedDateKey] = useState<string>(() =>
    history[todayKey] ? todayKey : sortedDateKeys[0] ?? todayKey
  );
  const [subView, setSubView] = useState<HistorySubView>('drivers');

  // Keep selectedDateKey valid if history changes (e.g. import or new day)
  useEffect(() => {
    if (!history[selectedDateKey] && sortedDateKeys.length > 0) {
      setSelectedDateKey(history[todayKey] ? todayKey : sortedDateKeys[0]);
    }
  }, [history, selectedDateKey, sortedDateKeys, todayKey]);

  const selectedRecord: DayRecord | undefined = history[selectedDateKey];

  const driverSnapshots: DayDriverSnapshot[] = useMemo(() => {
    if (!selectedRecord) return [];
    return Object.values(selectedRecord.drivers).sort((a, b) => {
      if ((b.lastCheckedAt ?? 0) !== (a.lastCheckedAt ?? 0)) {
        return (b.lastCheckedAt ?? 0) - (a.lastCheckedAt ?? 0);
      }
      if (b.checksCount !== a.checksCount) return b.checksCount - a.checksCount;
      return a.name.localeCompare(b.name);
    });
  }, [selectedRecord]);

  const timelineEvents: ActivityLogEntry[] = useMemo(() => {
    if (!selectedRecord) return [];
    return [...selectedRecord.events].sort((a, b) => b.timestamp - a.timestamp);
  }, [selectedRecord]);

  const dayStats = useMemo(() => {
    if (!selectedRecord) {
      return { verifiedDrivers: 0, totalChecks: 0, rounds: 1, totalDurationMs: 0 };
    }
    let verifiedDrivers = 0;
    let totalChecks = 0;
    let totalDurationMs = 0;
    for (const snap of Object.values(selectedRecord.drivers)) {
      if (snap.checksCount > 0) verifiedDrivers++;
      totalChecks += snap.checksCount;
      totalDurationMs += snap.totalDurationMs;
    }
    return {
      verifiedDrivers,
      totalChecks,
      rounds: selectedRecord.rounds || 1,
      totalDurationMs,
    };
  }, [selectedRecord]);

  return (
    <section className="history-view" aria-label="Verification history and logs">
      {/* Header */}
      <div className="history-header">
        <div className="history-header-left">
          <button
            type="button"
            className="history-back-btn"
            onClick={onClose}
            title="Back to Live Workspace (Esc)"
          >
            <ArrowLeft size={15} />
            <span>Live</span>
          </button>
          <h2 className="history-title">History &amp; Logs</h2>
        </div>

        {isDesktop && onOpenLogsFolder && (
          <button
            type="button"
            className="history-folder-btn"
            onClick={onOpenLogsFolder}
            title="Open local logs folder"
          >
            <FolderOpen size={14} />
            <span>Logs</span>
          </button>
        )}
      </div>

      {/* Friendly Horizontal Date Selector */}
      {sortedDateKeys.length > 0 && (
        <nav className="history-date-bar" aria-label="Select date">
          {sortedDateKeys.map((dateKey) => {
            const rec = history[dateKey];
            const checks = rec ? getDayChecksCount(rec) : 0;
            const isSelected = dateKey === selectedDateKey;
            return (
              <button
                key={dateKey}
                type="button"
                className={`history-date-pill ${isSelected ? 'active' : ''}`}
                onClick={() => setSelectedDateKey(dateKey)}
              >
                <Calendar size={13} className="meta-icon" aria-hidden="true" />
                <span>{formatHistoryDateLabel(dateKey, todayKey)}</span>
                <span className="pill-count">{checks}</span>
              </button>
            );
          })}
        </nav>
      )}

      {!selectedRecord ? (
        <div className="empty-box">
          <span className="stat-tile-icon is-blue" aria-hidden="true">
            <History size={18} />
          </span>
          <p className="empty-title">No history recorded yet</p>
          <p className="empty-sub">
            Verification checks, holds, and rounds will appear here automatically.
          </p>
        </div>
      ) : (
        <>
          {/* Daily Summary Strip */}
          <div className="history-stats-grid">
            <div className="history-stat-tile">
              <span className="stat-tile-icon is-green" aria-hidden="true">
                <CheckCircle2 size={15} />
              </span>
              <span className="stat-val">{dayStats.verifiedDrivers}</span>
              <span className="stat-lbl">Verified</span>
            </div>
            <div className="history-stat-tile">
              <span className="stat-tile-icon is-blue" aria-hidden="true">
                <ClipboardCheck size={15} />
              </span>
              <span className="stat-val">{dayStats.totalChecks}</span>
              <span className="stat-lbl">Checks</span>
            </div>
            <div className="history-stat-tile">
              <span className="stat-tile-icon is-violet" aria-hidden="true">
                <RefreshCw size={15} />
              </span>
              <span className="stat-val">R{dayStats.rounds}</span>
              <span className="stat-lbl">Rounds</span>
            </div>
            <div className="history-stat-tile">
              <span className="stat-tile-icon is-amber" aria-hidden="true">
                <Timer size={15} />
              </span>
              <span className="stat-val">
                {dayStats.totalDurationMs > 0 ? formatDuration(dayStats.totalDurationMs) : '0m'}
              </span>
              <span className="stat-lbl">Tracked</span>
            </div>
          </div>

          {/* Segmented View Toggle */}
          <div className="history-segmented" role="tablist" aria-label="History view mode">
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'drivers'}
              className={`seg-btn ${subView === 'drivers' ? 'active' : ''}`}
              onClick={() => setSubView('drivers')}
            >
              <Users size={14} className="meta-icon" aria-hidden="true" />
              <span>By Driver</span>
              <span className="pill-count">{driverSnapshots.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'timeline'}
              className={`seg-btn ${subView === 'timeline' ? 'active' : ''}`}
              onClick={() => setSubView('timeline')}
            >
              <Clock size={14} className="meta-icon" aria-hidden="true" />
              <span>Timeline</span>
              <span className="pill-count">{timelineEvents.length}</span>
            </button>
          </div>

          {/* Content List */}
          {subView === 'drivers' ? (
            driverSnapshots.length === 0 ? (
              <div className="empty-box">
                <span className="stat-tile-icon is-blue" aria-hidden="true">
                  <Users size={18} />
                </span>
                <p className="empty-title">No drivers checked on this day</p>
                <p className="empty-sub">Switch to Timeline to inspect other activity.</p>
              </div>
            ) : (
              <div className="queue-list history-driver-list">
                {driverSnapshots.map((snap) => (
                  <div key={snap.driverId} className="history-driver-row">
                    <div className="history-driver-top">
                      <div className="history-driver-left">
                        <span className="history-driver-name truncate-text">{snap.name}</span>
                        {snap.eldLocked && (
                          <span className="eld-lock-mini" title="ELD Locked">
                            <Lock size={11} />
                          </span>
                        )}
                      </div>

                      <div className="history-driver-right">
                        {snap.truckNumber && (
                          <span className="truck-pill truck-pill-sm" title={`Truck #${snap.truckNumber}`}>
                            <Truck size={11} className="meta-icon" aria-hidden="true" />
                            <span>#{snap.truckNumber}</span>
                          </span>
                        )}
                        <span
                          className="history-checks-badge"
                          title={`${snap.checksCount} verification check${snap.checksCount === 1 ? '' : 's'}`}
                        >
                          <CheckCircle2 size={11} className="meta-icon" aria-hidden="true" />
                          <span>{snap.checksCount}x</span>
                        </span>
                      </div>
                    </div>

                    <div className="history-driver-sub">
                      <div className="history-meta-group">
                        {snap.companyName && (
                          <span className="history-meta-item" title={`Company: ${snap.companyName}`}>
                            <Building2 size={12} className="meta-icon" aria-hidden="true" />
                            <span className="truncate-text">{snap.companyName}</span>
                          </span>
                        )}
                        {snap.dispatchName && (
                          <span className="history-meta-item" title={`Dispatch: ${snap.dispatchName}`}>
                            <Headset size={12} className="meta-icon" aria-hidden="true" />
                            <span className="truncate-text">{snap.dispatchName}</span>
                          </span>
                        )}
                        {!snap.companyName && !snap.dispatchName && (
                          <span className="history-meta-item">—</span>
                        )}
                      </div>

                      <div className="history-driver-meta history-meta-group">
                        <span className="history-meta-item" title="Last checked">
                          <Clock size={12} className="meta-icon" aria-hidden="true" />
                          <span>{snap.lastCheckedAt ? formatTime(snap.lastCheckedAt) : '—'}</span>
                        </span>
                        {snap.totalDurationMs > 0 && (
                          <span className="history-meta-item" title="Total tracked duration">
                            <Timer size={12} className="meta-icon" aria-hidden="true" />
                            <span>{formatDuration(snap.totalDurationMs)}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {snap.notes && (
                      <div className="history-driver-note">
                        <StickyNote size={12} className="meta-icon" aria-hidden="true" />
                        <span className="truncate-text">{snap.notes}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )
          ) : timelineEvents.length === 0 ? (
            <div className="empty-box">
              <span className="stat-tile-icon is-blue" aria-hidden="true">
                <Clock size={18} />
              </span>
              <p className="empty-title">No events logged on this day</p>
              <p className="empty-sub">Actions like Verify, Hold, and Follow-up appear here.</p>
            </div>
          ) : (
            <div className="queue-list history-timeline-list">
              {timelineEvents.map((ev) => {
                const meta = getEventMeta(ev.type);
                return (
                  <div key={ev.id} className="timeline-row">
                    <span className={`timeline-icon ${meta.toneClass}`} aria-hidden="true">
                      {meta.icon}
                    </span>

                    <div className="timeline-body">
                      <div className="timeline-top">
                        <span className="timeline-primary truncate-text">
                          <strong>{meta.label}</strong>
                          {ev.type === 'new_round'
                            ? ` · Round #${ev.roundNumber}`
                            : ev.driverName
                            ? ` · ${ev.driverName}`
                            : ''}
                          {ev.truckNumber ? (
                            <span className="timeline-truck">
                              {' '}
                              <Truck size={11} className="meta-icon" aria-hidden="true" />#{ev.truckNumber}
                            </span>
                          ) : null}
                        </span>
                        <span className="timeline-time">{formatTime(ev.timestamp)}</span>
                      </div>

                      {(ev.durationMs || ev.note) && (
                        <div className="timeline-detail">
                          {ev.durationMs ? (
                            <span className="timeline-dur">
                              <Timer size={11} className="meta-icon" aria-hidden="true" />
                              <span>{formatDuration(ev.durationMs)}</span>
                            </span>
                          ) : null}
                          {ev.note ? <span className="truncate-text">{ev.note}</span> : null}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Footer Export Bar */}
          <div className="history-export-bar">
            <button
              type="button"
              className="btn btn-secondary btn-compact history-export-btn"
              onClick={() => onExportDayCsv(selectedDateKey)}
            >
              <FileSpreadsheet size={14} />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-compact history-export-btn"
              onClick={() => onExportDayJson(selectedDateKey)}
            >
              <Download size={14} />
              <span>Export JSON</span>
            </button>
          </div>
        </>
      )}
    </section>
  );
};

export const HistoryView = React.memo(HistoryViewInner);

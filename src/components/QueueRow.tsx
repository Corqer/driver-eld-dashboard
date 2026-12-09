import React, { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Clock,
  Copy,
  Lock,
  Pencil,
  Play,
  StickyNote,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import type { Driver } from '../types';
import { formatDriverSummary, formatFollowUpBadge, formatTime } from '../utils';

export interface QueueRowProps {
  driver: Driver;
  hasActiveDriver: boolean;
  now: number;
  copiedCell: string | null;
  isExpanded: boolean;
  onToggleExpand: (driverId: string) => void;
  onStartOrSwitch: (driver: Driver) => void;
  onQuickVerify: (driver: Driver) => void;
  onRevertToPending: (driver: Driver) => void;
  onSetFollowUp: (driverId: string, minutesFromNow: number | null) => void;
  onClearFollowUp: (driverId: string) => void;
  onToggleEldLock: (driver: Driver) => void;
  onSaveNote: (driverId: string, note: string) => void;
  onCopy: (value: string, cellKey: string, label?: string) => void;
  onEdit: (driver: Driver) => void;
  onDelete: (driver: Driver) => void;
}

const TIMER_PRESETS: { label: string; minutes: number | null }[] = [
  { label: '+15m', minutes: 15 },
  { label: '+30m', minutes: 30 },
  { label: '+1h', minutes: 60 },
  { label: '+2h', minutes: 120 },
  { label: 'No timer', minutes: null },
];

const QueueRowInner: React.FC<QueueRowProps> = ({
  driver,
  hasActiveDriver,
  now,
  copiedCell,
  isExpanded,
  onToggleExpand,
  onStartOrSwitch,
  onQuickVerify,
  onRevertToPending,
  onSetFollowUp,
  onClearFollowUp,
  onToggleEldLock,
  onSaveNote,
  onCopy,
  onEdit,
  onDelete,
}) => {
  const [noteDraft, setNoteDraft] = useState(driver.notes);
  const [timerOpen, setTimerOpen] = useState(false);

  useEffect(() => {
    if (isExpanded) {
      setNoteDraft(driver.notes);
    } else {
      setTimerOpen(false);
    }
  }, [isExpanded, driver.notes]);

  const followUpBadge =
    driver.status === 'followup' ? formatFollowUpBadge(driver.followUpAt, now) : null;
  const isOverdue = Boolean(followUpBadge?.isOverdue);

  const dotClass = isOverdue
    ? 'dot-overdue'
    : driver.status === 'followup'
    ? 'dot-followup'
    : driver.status === 'verified'
    ? 'dot-verified'
    : 'dot-pending';

  const rowClasses = [
    'queue-row',
    isOverdue ? 'is-overdue' : '',
    driver.status === 'verified' ? 'is-verified' : '',
    isExpanded ? 'is-expanded' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const handleNoteCommit = () => {
    const trimmed = noteDraft.trim();
    if (trimmed !== driver.notes) {
      onSaveNote(driver.id, trimmed);
    }
  };

  return (
    <div className={rowClasses}>
      <div
        className="queue-row-main"
        onClick={() => onToggleExpand(driver.id)}
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggleExpand(driver.id);
          }
        }}
      >
        {/* Line 1: Status dot + Name + optional Violet Lock pill | #Truck + Start/Switch */}
        <div className="queue-line-1">
          <div className="queue-line-1-left">
            <span className={`status-dot ${dotClass}`} aria-hidden="true" />

            <button
              type="button"
              className={`copy-chip queue-name-btn ${
                copiedCell === `${driver.id}-name` ? 'copied' : ''
              }`}
              onClick={(e) => {
                e.stopPropagation();
                onCopy(driver.name, `${driver.id}-name`, 'Driver');
              }}
              title="Click to copy driver name"
            >
              <span className="truncate-text">{driver.name}</span>
              {copiedCell === `${driver.id}-name` && <Check size={11} className="chip-check" />}
            </button>

            {driver.eldLocked && (
              <span className="eld-lock-mini" title="ELD Locked">
                <Lock size={10} />
              </span>
            )}
          </div>

          <div className="queue-line-1-right">
            {driver.truckNumber && (
              <button
                type="button"
                className={`copy-chip truck-pill truck-pill-sm ${
                  copiedCell === `${driver.id}-truck` ? 'copied' : ''
                }`}
                onClick={(e) => {
                  e.stopPropagation();
                  onCopy(driver.truckNumber, `${driver.id}-truck`, 'Truck #');
                }}
                title={`Click to copy "${driver.truckNumber}"`}
              >
                <span>#{driver.truckNumber}</span>
                {copiedCell === `${driver.id}-truck` && <Check size={10} className="chip-check" />}
              </button>
            )}

            <button
              type="button"
              className="queue-start-btn"
              onClick={(e) => {
                e.stopPropagation();
                onStartOrSwitch(driver);
              }}
              title={
                hasActiveDriver
                  ? `Switch to ${driver.name} (puts current active driver on hold)`
                  : `Start verifying ${driver.name}`
              }
              aria-label={
                hasActiveDriver
                  ? `Switch to ${driver.name}`
                  : `Start verifying ${driver.name}`
              }
            >
              {hasActiveDriver ? (
                <ArrowLeftRight size={12} />
              ) : (
                <Play size={11} fill="currentColor" />
              )}
            </button>
          </div>
        </div>

        {/* Line 2: Quiet clickable Company · Dispatch | Minimal metadata */}
        <div className="queue-line-2">
          <div className="queue-meta-left">
            {driver.companyName && (
              <button
                type="button"
                className={`quiet-copy-text ${
                  copiedCell === `${driver.id}-company` ? 'copied' : ''
                }`}
                onClick={(e) => {
                  e.stopPropagation();
                  onCopy(driver.companyName, `${driver.id}-company`, 'Company');
                }}
                title={`Click to copy Company: ${driver.companyName}`}
              >
                <span className="truncate-text">{driver.companyName}</span>
                {copiedCell === `${driver.id}-company` && <Check size={10} className="chip-check" />}
              </button>
            )}

            {driver.companyName && driver.dispatchName && (
              <span className="meta-sep" aria-hidden="true">
                ·
              </span>
            )}

            {driver.dispatchName && (
              <button
                type="button"
                className={`quiet-copy-text ${
                  copiedCell === `${driver.id}-dispatch` ? 'copied' : ''
                }`}
                onClick={(e) => {
                  e.stopPropagation();
                  onCopy(driver.dispatchName, `${driver.id}-dispatch`, 'Dispatch');
                }}
                title={`Click to copy Dispatch: ${driver.dispatchName}`}
              >
                <span className="truncate-text">{driver.dispatchName}</span>
                {copiedCell === `${driver.id}-dispatch` && (
                  <Check size={10} className="chip-check" />
                )}
              </button>
            )}
          </div>

          <div className="queue-meta-right">
            {driver.status === 'followup' && (
              <span className={`queue-followup-meta ${isOverdue ? 'is-overdue' : ''}`}>
                {followUpBadge ? followUpBadge.label : 'Follow-up'}
              </span>
            )}

            {driver.status !== 'followup' && driver.checksToday > 0 && (
              <span className="queue-checks-meta">
                {driver.checksToday}x · {formatTime(driver.lastCheckedAt)}
              </span>
            )}

            {driver.status === 'pending' && driver.checksToday === 0 && (
              <span className="queue-unchecked-meta">Pending</span>
            )}

            {driver.notes && !isExpanded && (
              <span className="queue-note-indicator" title={driver.notes}>
                <StickyNote size={10} />
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Expanded Inline Controls (no context switch required) */}
      {isExpanded && (
        <div className="queue-row-expanded" onClick={(e) => e.stopPropagation()}>
          <div className="queue-note-box">
            <textarea
              rows={2}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              onBlur={handleNoteCommit}
              placeholder="Add note or ELD lock reason…"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  handleNoteCommit();
                }
              }}
            />
          </div>

          <div className="queue-expanded-actions">
            <button
              type="button"
              className={`q-action-pill ${
                driver.status === 'verified' ? 'is-verified-state' : 'is-verify'
              }`}
              onClick={() =>
                driver.status === 'verified' ? onRevertToPending(driver) : onQuickVerify(driver)
              }
              title={
                driver.status === 'verified'
                  ? 'Mark Pending'
                  : 'Quick Verify (+1 check)'
              }
            >
              <Check size={12} strokeWidth={2.5} />
              <span>{driver.status === 'verified' ? 'Mark Pending' : 'Verify'}</span>
            </button>

            <button
              type="button"
              className={`q-action-pill ${
                timerOpen || driver.status === 'followup' ? 'is-followup' : ''
              }`}
              onClick={() => setTimerOpen((prev) => !prev)}
              title="Set follow-up timer"
            >
              <Clock size={12} />
              <span>Follow-up</span>
            </button>

            <button
              type="button"
              className={`q-action-pill ${driver.eldLocked ? 'is-locked' : ''}`}
              onClick={() => onToggleEldLock(driver)}
              title={driver.eldLocked ? 'Unlock ELD' : 'Mark ELD as Locked'}
            >
              {driver.eldLocked ? <Lock size={12} /> : <Unlock size={12} />}
              <span>{driver.eldLocked ? 'Locked' : 'Lock'}</span>
            </button>

            <div className="queue-expanded-spacer" />

            <button
              type="button"
              className={`q-icon-btn ${copiedCell === `${driver.id}-all` ? 'is-copied' : ''}`}
              onClick={() => onCopy(formatDriverSummary(driver), `${driver.id}-all`, 'All details')}
              title="Copy all details"
              aria-label="Copy all details"
            >
              {copiedCell === `${driver.id}-all` ? <Check size={13} /> : <Copy size={13} />}
            </button>

            <button
              type="button"
              className="q-icon-btn"
              onClick={() => onEdit(driver)}
              title="Edit driver"
              aria-label="Edit driver"
            >
              <Pencil size={13} />
            </button>

            <button
              type="button"
              className="q-icon-btn is-danger"
              onClick={() => onDelete(driver)}
              title="Delete driver"
              aria-label="Delete driver"
            >
              <Trash2 size={13} />
            </button>
          </div>

          {timerOpen && (
            <div className="inline-drawer timer-drawer">
              <div className="timer-chips">
                {TIMER_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className="timer-chip-btn"
                    onClick={() => {
                      onSetFollowUp(driver.id, p.minutes);
                      setTimerOpen(false);
                    }}
                  >
                    {p.label}
                  </button>
                ))}
                {driver.status === 'followup' && (
                  <button
                    type="button"
                    className="timer-chip-btn is-clear"
                    onClick={() => {
                      onClearFollowUp(driver.id);
                      setTimerOpen(false);
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
              <button
                type="button"
                className="drawer-close-btn"
                onClick={() => setTimerOpen(false)}
                aria-label="Close timer presets"
              >
                <X size={13} />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const QueueRow = React.memo(QueueRowInner);

import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Headset,
  Lock,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  StickyNote,
  Trash2,
  Truck,
  Unlock,
  X,
} from 'lucide-react';
import type { Driver } from '../types';
import { formatDriverSummary, formatDuration, getDriverElapsedMs } from '../utils';

export interface FocusStageProps {
  driver: Driver | null;
  lastHeldDriver: Driver | null;
  now: number;
  copiedCell: string | null;
  onVerify: (driver: Driver) => void;
  onHold: (driver: Driver) => void;
  onSetFollowUp: (driverId: string, minutesFromNow: number | null) => void;
  onToggleEldLock: (driver: Driver) => void;
  onSaveNote: (driverId: string, note: string) => void;
  onCancelActive: (driver: Driver) => void;
  onResumeDriver: (driver: Driver) => void;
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

const FocusStageInner: React.FC<FocusStageProps> = ({
  driver,
  lastHeldDriver,
  now,
  copiedCell,
  onVerify,
  onHold,
  onSetFollowUp,
  onToggleEldLock,
  onSaveNote,
  onCancelActive,
  onResumeDriver,
  onCopy,
  onEdit,
  onDelete,
}) => {
  const [noteDraft, setNoteDraft] = useState(driver?.notes ?? '');
  const [timerOpen, setTimerOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const moreRef = useRef<HTMLDivElement | null>(null);
  const prevDriverRef = useRef<{ id: string; savedNote: string } | null>(
    driver ? { id: driver.id, savedNote: driver.notes } : null
  );
  const draftRef = useRef<string>(driver?.notes ?? '');
  const onSaveNoteRef = useRef(onSaveNote);
  onSaveNoteRef.current = onSaveNote;

  const activeDriverId = driver?.id ?? null;
  const activeDriverNotes = driver?.notes ?? '';

  // Keep draftRef always in sync with noteDraft
  draftRef.current = noteDraft;

  // Sync draft when switching active driver (flushing unsaved typing for previous driver first!)
  // or when note changes externally (e.g. Edit Modal)
  useEffect(() => {
    const prev = prevDriverRef.current;

    if (prev && prev.id !== activeDriverId) {
      const pendingTrimmed = draftRef.current.trim();
      if (pendingTrimmed !== prev.savedNote) {
        onSaveNoteRef.current(prev.id, pendingTrimmed);
      }
      prevDriverRef.current = activeDriverId
        ? { id: activeDriverId, savedNote: activeDriverNotes }
        : null;
      draftRef.current = activeDriverNotes;
      setNoteDraft(activeDriverNotes);
      setTimerOpen(false);
      setMoreOpen(false);
    } else if (!prev && activeDriverId) {
      prevDriverRef.current = { id: activeDriverId, savedNote: activeDriverNotes };
      draftRef.current = activeDriverNotes;
      setNoteDraft(activeDriverNotes);
      setTimerOpen(false);
      setMoreOpen(false);
    } else if (prev && prev.id === activeDriverId && activeDriverNotes !== prev.savedNote) {
      prev.savedNote = activeDriverNotes;
      draftRef.current = activeDriverNotes;
      setNoteDraft(activeDriverNotes);
    }
  }, [activeDriverId, activeDriverNotes]);

  // Flush any unsaved note if FocusStage unmounts (e.g. switching to HistoryView)
  useEffect(() => {
    return () => {
      const prev = prevDriverRef.current;
      if (prev) {
        const pendingTrimmed = draftRef.current.trim();
        if (pendingTrimmed !== prev.savedNote) {
          onSaveNoteRef.current(prev.id, pendingTrimmed);
        }
      }
    };
  }, []);

  // Debounced auto-save (500ms) keyed ONLY on [noteDraft, activeDriverId]
  // so parent clock ticks never reset/cancel the debounce timer
  useEffect(() => {
    if (!activeDriverId) return;
    const trimmed = noteDraft.trim();
    if (prevDriverRef.current && trimmed === prevDriverRef.current.savedNote) return;

    const timerId = window.setTimeout(() => {
      const current = prevDriverRef.current;
      if (current && current.id === activeDriverId && trimmed !== current.savedNote) {
        current.savedNote = trimmed;
        onSaveNoteRef.current(activeDriverId, trimmed);
      }
    }, 500);

    return () => window.clearTimeout(timerId);
  }, [noteDraft, activeDriverId]);

  // Close overflow menu on outside click
  useEffect(() => {
    if (!moreOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [moreOpen]);

  const flushNoteNow = () => {
    const current = prevDriverRef.current;
    if (!current) return;
    const trimmed = draftRef.current.trim();
    if (trimmed !== current.savedNote) {
      current.savedNote = trimmed;
      onSaveNoteRef.current(current.id, trimmed);
    }
  };

  if (!driver) {
    return (
      <section className="focus-stage-idle" aria-label="No active driver">
        <div className="focus-idle-text">
          <span className="idle-dot" />
          <span>
            {lastHeldDriver
              ? 'No active driver'
              : 'No active driver — click ▶ below to start'}
          </span>
        </div>
        {lastHeldDriver && (
          <button
            type="button"
            className="btn-resume-idle"
            onClick={() => onResumeDriver(lastHeldDriver)}
            title={`Resume verifying ${lastHeldDriver.name}`}
          >
            <Play size={12} fill="currentColor" />
            <span className="truncate-text">Resume {lastHeldDriver.name}</span>
          </button>
        )}
      </section>
    );
  }

  const elapsedLabel = formatDuration(getDriverElapsedMs(driver, now));

  return (
    <section className="focus-stage-card" aria-label="Currently verifying driver">
      {/* Header: Pulsing Active Label + ELD Lock Badge + Calm Elapsed Timer */}
      <div className="focus-header">
        <div className="focus-header-left">
          <span className="status-badge status-active">
            <span className="live-dot" aria-hidden="true" />
            <span>NOW VERIFYING</span>
          </span>
          {driver.eldLocked && (
            <button
              type="button"
              className="eld-lock-pill"
              onClick={() => onToggleEldLock(driver)}
              title="ELD is Locked — click to unlock"
            >
              <Lock size={10} />
              <span>LOCKED</span>
            </button>
          )}
        </div>

        <div className="focus-header-right">
          <span className="focus-timer" title="Elapsed verification time">
            <Clock size={12} className="meta-icon" aria-hidden="true" />
            <span>{elapsedLabel}</span>
          </span>
          {driver.checksToday > 0 && (
            <span className="focus-checks-badge" title={`${driver.checksToday} checks today`}>
              <CheckCircle2 size={12} className="meta-icon" aria-hidden="true" />
              <span>{driver.checksToday}x</span>
            </span>
          )}
        </div>
      </div>

      {/* Line 1: Bold Click-to-Copy Name + Mono #Truck + Copy All */}
      <div className="focus-identity-row">
        <div className="focus-identity-left">
          <button
            type="button"
            className={`copy-chip focus-name-btn ${
              copiedCell === `${driver.id}-name` ? 'copied' : ''
            }`}
            onClick={() => onCopy(driver.name, `${driver.id}-name`, 'Driver')}
            title="Click to copy driver name"
          >
            <span className="truncate-text">{driver.name}</span>
            {copiedCell === `${driver.id}-name` ? (
              <Check size={13} className="chip-check" aria-hidden="true" />
            ) : (
              <Copy size={13} className="copy-cue-icon" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="focus-identity-right">
          {driver.truckNumber && (
            <button
              type="button"
              className={`copy-chip truck-pill truck-pill-lg ${
                copiedCell === `${driver.id}-truck` ? 'copied' : ''
              }`}
              onClick={() => onCopy(driver.truckNumber, `${driver.id}-truck`, 'Truck #')}
              title={`Click to copy "${driver.truckNumber}"`}
            >
              <Truck size={13} className="meta-icon" aria-hidden="true" />
              <span>#{driver.truckNumber}</span>
              {copiedCell === `${driver.id}-truck` ? (
                <Check size={11} className="chip-check" aria-hidden="true" />
              ) : (
                <Copy size={11} className="copy-cue-icon" aria-hidden="true" />
              )}
            </button>
          )}

          <button
            type="button"
            className={`focus-copy-all-btn ${
              copiedCell === `${driver.id}-all` ? 'is-copied' : ''
            }`}
            onClick={() => onCopy(formatDriverSummary(driver), `${driver.id}-all`, 'All details')}
            title="Copy all driver details"
            aria-label="Copy all driver details"
          >
            {copiedCell === `${driver.id}-all` ? <Check size={14} /> : <Copy size={14} />}
          </button>
        </div>
      </div>

      {/* Line 2: Clean Company & Dispatch Copy Chips */}
      {(driver.companyName || driver.dispatchName) && (
        <div className="focus-chips-row">
          {driver.companyName && (
            <button
              type="button"
              className={`focus-meta-chip ${
                copiedCell === `${driver.id}-company` ? 'copied' : ''
              }`}
              onClick={() => onCopy(driver.companyName, `${driver.id}-company`, 'Company')}
              title={`Click to copy Company: ${driver.companyName}`}
            >
              <Building2 size={13} className="meta-icon" aria-hidden="true" />
              <span className="truncate-text">{driver.companyName}</span>
              {copiedCell === `${driver.id}-company` ? (
                <Check size={11} className="chip-check" aria-hidden="true" />
              ) : (
                <Copy size={11} className="copy-cue-icon" aria-hidden="true" />
              )}
            </button>
          )}

          {driver.dispatchName && (
            <button
              type="button"
              className={`focus-meta-chip ${
                copiedCell === `${driver.id}-dispatch` ? 'copied' : ''
              }`}
              onClick={() => onCopy(driver.dispatchName, `${driver.id}-dispatch`, 'Dispatch')}
              title={`Click to copy Dispatch: ${driver.dispatchName}`}
            >
              <Headset size={13} className="meta-icon" aria-hidden="true" />
              <span className="truncate-text">{driver.dispatchName}</span>
              {copiedCell === `${driver.id}-dispatch` ? (
                <Check size={11} className="chip-check" aria-hidden="true" />
              ) : (
                <Copy size={11} className="copy-cue-icon" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      )}

      {/* Line 3: Auto-Saving Inline Note */}
      <div className="focus-note-wrap">
        <StickyNote size={13} className="focus-note-icon" aria-hidden="true" />
        <textarea
          rows={1}
          className="focus-note-input"
          value={noteDraft}
          onChange={(e) => setNoteDraft(e.target.value)}
          onBlur={flushNoteNow}
          placeholder="Add note or ELD lock reason… (auto-saves)"
          aria-label="Driver note"
        />
      </div>

      {/* Action Bar */}
      <div className="focus-actions">
        <button
          type="button"
          className="focus-btn-verify"
          onClick={() => {
            flushNoteNow();
            onVerify(driver);
          }}
        >
          <Check size={14} strokeWidth={2.75} />
          <span>Verified</span>
        </button>

        <button
          type="button"
          className="focus-btn-secondary"
          onClick={() => {
            flushNoteNow();
            onHold(driver);
          }}
          title="Place driver On Hold"
        >
          <Pause size={13} />
          <span>Hold</span>
        </button>

        <button
          type="button"
          className={`focus-btn-icon ${timerOpen ? 'is-followup-open' : ''}`}
          onClick={() => setTimerOpen((prev) => !prev)}
          title="Schedule follow-up"
          aria-label="Schedule follow-up"
          aria-expanded={timerOpen}
        >
          <Clock size={14} />
        </button>

        <button
          type="button"
          className={`focus-btn-icon ${driver.eldLocked ? 'is-eld-locked' : ''}`}
          onClick={() => onToggleEldLock(driver)}
          title={driver.eldLocked ? 'Unlock ELD' : 'Mark ELD as Locked'}
          aria-label={driver.eldLocked ? 'Unlock ELD' : 'Mark ELD as Locked'}
        >
          {driver.eldLocked ? <Lock size={14} /> : <Unlock size={14} />}
        </button>

        <div className="card-more-wrap" ref={moreRef}>
          <button
            type="button"
            className={`focus-btn-icon ${moreOpen ? 'is-active' : ''}`}
            onClick={() => setMoreOpen((prev) => !prev)}
            title="More options"
            aria-label="More options"
          >
            <MoreHorizontal size={14} />
          </button>

          {moreOpen && (
            <div className="card-more-menu menu-down" role="menu">
              <button
                type="button"
                className="card-more-item"
                onClick={() => {
                  setMoreOpen(false);
                  onCancelActive(driver);
                }}
              >
                <RotateCcw size={13} />
                <span>Cancel session</span>
              </button>
              <button
                type="button"
                className="card-more-item"
                onClick={() => {
                  setMoreOpen(false);
                  flushNoteNow();
                  onEdit(driver);
                }}
              >
                <Pencil size={13} />
                <span>Edit Driver</span>
              </button>
              <button
                type="button"
                className="card-more-item is-danger"
                onClick={() => {
                  setMoreOpen(false);
                  onDelete(driver);
                }}
              >
                <Trash2 size={13} />
                <span>Delete</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Inline Follow-Up Quick-Timer Strip */}
      {timerOpen && (
        <div className="inline-drawer timer-drawer">
          <div className="timer-chips">
            {TIMER_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className="timer-chip-btn"
                onClick={() => {
                  flushNoteNow();
                  onSetFollowUp(driver.id, p.minutes);
                  setTimerOpen(false);
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="drawer-close-btn"
            onClick={() => setTimerOpen(false)}
            aria-label="Close follow-up timer"
          >
            <X size={13} />
          </button>
        </div>
      )}
    </section>
  );
};

export const FocusStage = React.memo(FocusStageInner);

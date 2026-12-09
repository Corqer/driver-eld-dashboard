import React from 'react';
import {
  ArrowLeftRight,
  Building2,
  Check,
  Copy,
  Lock,
  Pause,
  Play,
  StickyNote,
  Truck,
  X,
} from 'lucide-react';
import type { Driver } from '../types';
import { formatDuration } from '../utils';

export interface OnHoldDockProps {
  drivers: Driver[];
  hasActiveDriver: boolean;
  now: number;
  copiedCell: string | null;
  onSwapOrResume: (driver: Driver) => void;
  onQuickVerify: (driver: Driver) => void;
  onDismissHold: (driver: Driver) => void;
  onCopy: (value: string, cellKey: string, label?: string) => void;
}

const OnHoldDockInner: React.FC<OnHoldDockProps> = ({
  drivers,
  hasActiveDriver,
  now,
  copiedCell,
  onSwapOrResume,
  onQuickVerify,
  onDismissHold,
  onCopy,
}) => {
  if (drivers.length === 0) return null;

  return (
    <section className="on-hold-dock" aria-label={`On hold drivers (${drivers.length})`}>
      <div className="hold-dock-header">
        <span className="hold-dock-eyebrow">ON HOLD ({drivers.length})</span>
      </div>

      <div className="hold-dock-list">
        {drivers.map((driver) => {
          const heldMs = Math.max(0, now - (driver.heldAt ?? now));
          const heldLabel = formatDuration(heldMs);

          return (
            <div key={driver.id} className="hold-row">
              <div className="hold-row-top">
                <div className="hold-row-left">
                  <button
                    type="button"
                    className={`copy-chip hold-name-btn ${
                      copiedCell === `${driver.id}-name` ? 'copied' : ''
                    }`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onCopy(driver.name, `${driver.id}-name`, 'Driver');
                    }}
                    title="Click to copy driver name"
                  >
                    <span className="truncate-text">{driver.name}</span>
                    {copiedCell === `${driver.id}-name` ? (
                      <Check size={11} className="chip-check" aria-hidden="true" />
                    ) : (
                      <Copy size={11} className="copy-cue-icon" aria-hidden="true" />
                    )}
                  </button>
                </div>

                <div className="hold-row-right">
                  <div className="hold-hover-actions">
                    <button
                      type="button"
                      className="hold-micro-btn is-verify"
                      onClick={(e) => {
                        e.stopPropagation();
                        onQuickVerify(driver);
                      }}
                      title="Quick verify"
                      aria-label={`Verify ${driver.name}`}
                    >
                      <Check size={12} strokeWidth={2.75} />
                    </button>
                    <button
                      type="button"
                      className="hold-micro-btn is-dismiss"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDismissHold(driver);
                      }}
                      title="Return to queue"
                      aria-label={`Dismiss hold for ${driver.name}`}
                    >
                      <X size={12} />
                    </button>
                  </div>

                  <button
                    type="button"
                    className="hold-swap-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSwapOrResume(driver);
                    }}
                    title={
                      hasActiveDriver
                        ? `Swap to ${driver.name} (puts current active driver on hold)`
                        : `Resume verifying ${driver.name}`
                    }
                  >
                    {hasActiveDriver ? (
                      <>
                        <ArrowLeftRight size={11} />
                        <span>Swap</span>
                      </>
                    ) : (
                      <>
                        <Play size={11} fill="currentColor" />
                        <span>Resume</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="hold-meta-row">
                <div className="hold-meta-left">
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
                      <Truck size={12} className="meta-icon" aria-hidden="true" />
                      <span>#{driver.truckNumber}</span>
                      {copiedCell === `${driver.id}-truck` ? (
                        <Check size={11} className="chip-check" aria-hidden="true" />
                      ) : (
                        <Copy size={11} className="copy-cue-icon" aria-hidden="true" />
                      )}
                    </button>
                  )}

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
                      <Building2 size={12} className="meta-icon" aria-hidden="true" />
                      <span className="truncate-text">{driver.companyName}</span>
                      {copiedCell === `${driver.id}-company` ? (
                        <Check size={11} className="chip-check" aria-hidden="true" />
                      ) : (
                        <Copy size={11} className="copy-cue-icon" aria-hidden="true" />
                      )}
                    </button>
                  )}
                </div>

                <div className="hold-meta-right">
                  {driver.eldLocked && (
                    <span className="eld-lock-mini" title="ELD Locked">
                      <Lock size={11} />
                    </span>
                  )}

                  {driver.notes && (
                    <span className="queue-note-indicator" title={driver.notes}>
                      <StickyNote size={12} />
                    </span>
                  )}

                  <span className="status-badge status-hold" title="Time on hold">
                    <Pause size={10} aria-hidden="true" />
                    <span>On Hold · {heldLabel}</span>
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

export const OnHoldDock = React.memo(OnHoldDockInner);

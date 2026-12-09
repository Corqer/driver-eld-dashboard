import React from 'react';
import { ArrowLeftRight, Check, Lock, Pause, Play, X } from 'lucide-react';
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
              <div className="hold-row-left">
                <Pause size={12} className="hold-pause-icon" aria-hidden="true" />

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
                  {copiedCell === `${driver.id}-name` && <Check size={11} className="chip-check" />}
                </button>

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
                    {copiedCell === `${driver.id}-truck` && (
                      <Check size={10} className="chip-check" />
                    )}
                  </button>
                )}

                {driver.eldLocked && (
                  <span className="eld-lock-mini" title="ELD Locked">
                    <Lock size={10} />
                  </span>
                )}
              </div>

              <div className="hold-row-right">
                <span className="hold-duration" title="Time on hold">
                  {heldLabel}
                </span>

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
          );
        })}
      </div>
    </section>
  );
};

export const OnHoldDock = React.memo(OnHoldDockInner);

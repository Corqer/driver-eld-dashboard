import React, { useEffect, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';

interface NewDayModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (options: { clearEldLocks: boolean; clearNotes: boolean }) => void;
}

export const NewDayModal: React.FC<NewDayModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
}) => {
  const [clearEldLocks, setClearEldLocks] = useState(false);
  const [clearNotes, setClearNotes] = useState(false);

  // Always reset destructive checkboxes when opening the modal
  useEffect(() => {
    if (isOpen) {
      setClearEldLocks(false);
      setClearNotes(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-sm" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-group">
            <RotateCcw size={18} className="text-blue" />
            <h2>Start New Day</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-form">
          <p className="modal-description">
            This resets all drivers back to <strong>Pending</strong>, resets today&apos;s check
            counts to <strong>0</strong>, clears follow-up timers, and starts{' '}
            <strong>Round #1</strong>.
          </p>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={clearEldLocks}
              onChange={(e) => setClearEldLocks(e.target.checked)}
            />
            <span>Also unlock all ELD Locked flags</span>
          </label>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={clearNotes}
              onChange={(e) => setClearNotes(e.target.checked)}
            />
            <span>Also clear all driver notes</span>
          </label>

          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onConfirm({ clearEldLocks, clearNotes });
                onClose();
              }}
            >
              Start New Day
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

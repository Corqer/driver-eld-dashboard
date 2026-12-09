import React, { useEffect, useState } from 'react';
import { Lock, X } from 'lucide-react';
import type { Driver } from '../types';

interface DriverModalProps {
  isOpen: boolean;
  editingDriver: Driver | null;
  existingCompanies: string[];
  existingDispatches: string[];
  onClose: () => void;
  onSave: (data: {
    name: string;
    truckNumber: string;
    companyName: string;
    dispatchName: string;
    eldLocked: boolean;
    notes: string;
  }) => void;
}

export const DriverModal: React.FC<DriverModalProps> = ({
  isOpen,
  editingDriver,
  existingCompanies,
  existingDispatches,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [truckNumber, setTruckNumber] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [dispatchName, setDispatchName] = useState('');
  const [eldLocked, setEldLocked] = useState(false);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (isOpen) {
      if (editingDriver) {
        setName(editingDriver.name);
        setTruckNumber(editingDriver.truckNumber);
        setCompanyName(editingDriver.companyName);
        setDispatchName(editingDriver.dispatchName);
        setEldLocked(editingDriver.eldLocked);
        setNotes(editingDriver.notes);
      } else {
        setName('');
        setTruckNumber('');
        setCompanyName('');
        setDispatchName('');
        setEldLocked(false);
        setNotes('');
      }
    }
  }, [isOpen, editingDriver]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({
      name: name.trim(),
      truckNumber: truckNumber.trim(),
      companyName: companyName.trim(),
      dispatchName: dispatchName.trim(),
      eldLocked,
      notes: notes.trim(),
    });
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{editingDriver ? 'Edit Driver' : 'Add New Driver'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-form">
          <div className="form-grid">
            <label className="form-field">
              <span>Driver Name *</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Marcus Vance"
                autoFocus
                required
              />
            </label>

            <label className="form-field">
              <span>Truck Number</span>
              <input
                type="text"
                value={truckNumber}
                onChange={(e) => setTruckNumber(e.target.value)}
                placeholder="e.g. 412"
              />
            </label>

            <label className="form-field">
              <span>Company Name</span>
              <input
                type="text"
                list="company-suggestions"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="e.g. Apex Freight LLC"
              />
              <datalist id="company-suggestions">
                {existingCompanies.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>

            <label className="form-field">
              <span>Dispatch Name</span>
              <input
                type="text"
                list="dispatch-suggestions"
                value={dispatchName}
                onChange={(e) => setDispatchName(e.target.value)}
                placeholder="e.g. Elena"
              />
              <datalist id="dispatch-suggestions">
                {existingDispatches.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </label>
          </div>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={eldLocked}
              onChange={(e) => setEldLocked(e.target.checked)}
            />
            <Lock size={15} className="text-amber" />
            <span>Mark ELD as Locked (cannot make changes right now)</span>
          </label>

          <label className="form-field">
            <span>Notes (optional)</span>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Waiting for driver to log off, special ELD rules, etc."
            />
          </label>

          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              {editingDriver ? 'Save Changes' : 'Add Driver'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

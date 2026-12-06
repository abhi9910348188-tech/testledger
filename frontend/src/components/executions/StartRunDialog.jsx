import { useState } from 'react';
import Modal from '../ui/Modal';

export default function StartRunDialog({ defaultName, members, caseCount, onClose, onStart }) {
  const [form, setForm] = useState({ name: defaultName, assignedTo: '', environment: 'staging' });
  const [busy, setBusy] = useState(false);
  const set = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const submit = async () => {
    setBusy(true);
    try {
      await onStart({ name: form.name, environment: form.environment, assignedTo: form.assignedTo ? Number(form.assignedTo) : null });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Start test run"
      subtitle={`${caseCount} test cases will be queued as pending`}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={busy || form.name.trim().length < 2} onClick={submit}>
            {busy ? 'Starting…' : 'Start run'}
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="field">
          <label htmlFor="run-name">Run name</label>
          <input id="run-name" name="name" className="input" value={form.name} onChange={set} />
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="run-assignee">Assign everything to</label>
            <select id="run-assignee" name="assignedTo" className="select" value={form.assignedTo} onChange={set}>
              <option value="">Keep each case's assignee</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="run-env">Environment</label>
            <input id="run-env" name="environment" className="input" value={form.environment} onChange={set} />
          </div>
        </div>
      </div>
    </Modal>
  );
}

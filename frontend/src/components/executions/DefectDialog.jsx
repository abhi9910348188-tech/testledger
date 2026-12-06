import { useState } from 'react';
import toast from 'react-hot-toast';
import { errorMessage } from '../../api/client';
import { defectsApi } from '../../api/endpoints';
import { SEVERITIES } from '../../utils/constants';
import { capitalize, caseKey } from '../../utils/format';
import Modal from '../ui/Modal';

/** Raise a defect, optionally linked to a failed execution. */
export default function DefectDialog({ projectId, testCase, execution, members = [], onClose, onCreated }) {
  const [form, setForm] = useState({
    title: testCase ? `${testCase.title} - fails` : '',
    description: execution?.comments ? `Observed: ${execution.comments}` : '',
    severity: 'major',
    assignedTo: '',
  });
  const [saving, setSaving] = useState(false);
  const set = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const submit = async () => {
    setSaving(true);
    try {
      const { data } = await defectsApi.create({
        projectId,
        testCaseId: testCase?.id ?? null,
        executionId: execution?.id ?? null,
        title: form.title,
        description: form.description,
        severity: form.severity,
        assignedTo: form.assignedTo ? Number(form.assignedTo) : null,
      });
      toast.success(`Defect #${data.id} logged`);
      onCreated?.(data);
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Log a defect"
      subtitle={testCase ? `${caseKey(testCase.id)}${execution ? ` · execution #${execution.id}` : ''}` : undefined}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={saving || form.title.trim().length < 3} onClick={submit}>
            {saving ? 'Saving…' : 'Log defect'}
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="field">
          <label htmlFor="d-title">Title</label>
          <input id="d-title" name="title" className="input" value={form.title} onChange={set} />
        </div>
        <div className="field">
          <label htmlFor="d-desc">Description</label>
          <textarea id="d-desc" name="description" className="textarea" value={form.description} onChange={set} />
        </div>
        <div className="form-grid">
          <div className="field">
            <label htmlFor="d-sev">Severity</label>
            <select id="d-sev" name="severity" className="select" value={form.severity} onChange={set}>
              {SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {capitalize(s)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="d-assignee">Assign to</label>
            <select id="d-assignee" name="assignedTo" className="select" value={form.assignedTo} onChange={set}>
              <option value="">Unassigned</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </Modal>
  );
}

import { memo, useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { projectsApi, suitesApi, testCasesApi } from '../api/endpoints';
import { PageLoader } from '../components/ui/Feedback';
import Icon from '../components/ui/Icon';
import { useProject } from '../context/ProjectContext';
import { CASE_STATUSES, PRIORITIES, TYPE_LABELS, TYPES } from '../utils/constants';
import { capitalize } from '../utils/format';

const blankStep = () => ({ key: crypto.randomUUID(), action: '', expectedResult: '' });

const EMPTY = {
  title: '',
  description: '',
  priority: 'medium',
  type: 'functional',
  status: 'ready',
  preconditions: '',
  postconditions: '',
  tags: [],
  assignedTo: '',
  suiteIds: [],
  steps: [blankStep()],
};

// Each step row is memoised; with stable callbacks from the parent only the
// row being edited re-renders while typing.
const StepRow = memo(function StepRow({ step, index, total, onChange, onRemove, onMove }) {
  return (
    <div className="step-row">
      <span className="step-num">{index + 1}</span>
      <textarea
        className="textarea"
        rows={2}
        style={{ minHeight: 60 }}
        placeholder="Action"
        value={step.action}
        onChange={(e) => onChange(step.key, 'action', e.target.value)}
        aria-label={`Step ${index + 1} action`}
      />
      <textarea
        className="textarea"
        rows={2}
        style={{ minHeight: 60 }}
        placeholder="Expected result"
        value={step.expectedResult}
        onChange={(e) => onChange(step.key, 'expectedResult', e.target.value)}
        aria-label={`Step ${index + 1} expected result`}
      />
      <div className="row" style={{ gap: 2, flexDirection: 'column' }}>
        <button type="button" className="btn btn-ghost btn-sm btn-icon" disabled={index === 0} onClick={() => onMove(index, -1)} aria-label="Move up">
          ↑
        </button>
        <button type="button" className="btn btn-ghost btn-sm btn-icon" disabled={index === total - 1} onClick={() => onMove(index, 1)} aria-label="Move down">
          ↓
        </button>
        <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => onRemove(step.key)} aria-label="Remove step">
          <Icon name="x" size={13} />
        </button>
      </div>
    </div>
  );
});

export default function TestCaseEditorPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { projectId, currentProject } = useProject();

  const [form, setForm] = useState(EMPTY);
  const [tagInput, setTagInput] = useState('');
  const [suites, setSuites] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [caseProjectId, setCaseProjectId] = useState(projectId);

  useEffect(() => {
    if (!isEdit) {
      setCaseProjectId(projectId);
      return;
    }
    testCasesApi
      .get(id)
      .then(({ data }) => {
        setCaseProjectId(data.projectId);
        setForm({
          title: data.title,
          description: data.description ?? '',
          priority: data.priority,
          type: data.type,
          status: data.status,
          preconditions: data.preconditions ?? '',
          postconditions: data.postconditions ?? '',
          tags: data.tags,
          assignedTo: data.assignedTo ?? '',
          suiteIds: data.suites.map((s) => s.id),
          steps: data.steps.length ? data.steps.map((s) => ({ key: String(s.id), action: s.action, expectedResult: s.expectedResult })) : [blankStep()],
        });
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [id, isEdit, projectId]);

  useEffect(() => {
    if (!caseProjectId) return;
    suitesApi.list(caseProjectId).then((r) => setSuites(r.data)).catch(() => {});
    projectsApi.members(caseProjectId).then((r) => setMembers(r.data.filter((m) => m.role !== 'read-only'))).catch(() => {});
  }, [caseProjectId]);

  // --- memoised handlers (useCallback) so StepRow's memo actually holds
  const setField = useCallback((e) => {
    const { name, value } = e.target;
    setForm((f) => ({ ...f, [name]: value }));
  }, []);

  const updateStep = useCallback((key, field, value) => {
    setForm((f) => ({ ...f, steps: f.steps.map((s) => (s.key === key ? { ...s, [field]: value } : s)) }));
  }, []);

  const removeStep = useCallback((key) => {
    setForm((f) => ({ ...f, steps: f.steps.length > 1 ? f.steps.filter((s) => s.key !== key) : [blankStep()] }));
  }, []);

  const moveStep = useCallback((index, delta) => {
    setForm((f) => {
      const steps = [...f.steps];
      const [moved] = steps.splice(index, 1);
      steps.splice(index + delta, 0, moved);
      return { ...f, steps };
    });
  }, []);

  const addStep = useCallback(() => setForm((f) => ({ ...f, steps: [...f.steps, blankStep()] })), []);

  const addTag = useCallback(() => {
    const tag = tagInput.trim().toLowerCase();
    if (!tag) return;
    setForm((f) => (f.tags.includes(tag) ? f : { ...f, tags: [...f.tags, tag] }));
    setTagInput('');
  }, [tagInput]);

  const removeTag = useCallback((tag) => setForm((f) => ({ ...f, tags: f.tags.filter((t) => t !== tag) })), []);

  const toggleSuite = useCallback((suiteId) => {
    setForm((f) => ({
      ...f,
      suiteIds: f.suiteIds.includes(suiteId) ? f.suiteIds.filter((s) => s !== suiteId) : [...f.suiteIds, suiteId],
    }));
  }, []);

  const handleSubmit = useCallback(
    async (e) => {
      e.preventDefault();
      setError('');
      const steps = form.steps
        .filter((s) => s.action.trim() || s.expectedResult.trim())
        .map(({ action, expectedResult }) => ({ action, expectedResult }));
      const payload = {
        ...form,
        steps,
        assignedTo: form.assignedTo === '' ? null : Number(form.assignedTo),
      };
      setSaving(true);
      try {
        const { data } = isEdit ? await testCasesApi.update(id, payload) : await testCasesApi.create({ ...payload, projectId: caseProjectId });
        toast.success(isEdit ? `Saved - now version ${data.version}` : 'Test case created');
        navigate(`/test-cases/${data.id}`);
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setSaving(false);
      }
    },
    [form, isEdit, id, caseProjectId, navigate],
  );

  if (loading) return <PageLoader />;

  return (
    <form onSubmit={handleSubmit}>
      <div className="page-header">
        <div>
          <div className="subtle">
            <Link to="/test-cases">Test cases</Link> / {isEdit ? `TC-${id}` : 'New'}
          </div>
          <h1>{isEdit ? 'Edit test case' : 'New test case'}</h1>
          {!isEdit && <p>In {currentProject?.name}</p>}
        </div>
        <div className="row">
          <button type="button" className="btn" onClick={() => navigate(-1)}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create test case'}
          </button>
        </div>
      </div>

      {error && (
        <div className="alert alert-danger" style={{ marginBottom: 16, whiteSpace: 'pre-line' }}>
          {error}
        </div>
      )}

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 2fr) minmax(280px, 1fr)', alignItems: 'start' }}>
        <div className="stack">
          <section className="card card-pad">
            <div className="form-grid">
              <div className="field full">
                <label htmlFor="title">Title *</label>
                <input id="title" name="title" className="input" value={form.title} onChange={setField} required minLength={3} maxLength={255} />
              </div>
              <div className="field full">
                <label htmlFor="description">Description</label>
                <textarea id="description" name="description" className="textarea" value={form.description} onChange={setField} />
              </div>
              <div className="field">
                <label htmlFor="preconditions">Pre-conditions</label>
                <textarea id="preconditions" name="preconditions" className="textarea" value={form.preconditions} onChange={setField} />
              </div>
              <div className="field">
                <label htmlFor="postconditions">Post-conditions</label>
                <textarea id="postconditions" name="postconditions" className="textarea" value={form.postconditions} onChange={setField} />
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h3>Test steps</h3>
                <p>Each step has an action and the result you expect to see.</p>
              </div>
              <button type="button" className="btn btn-sm" onClick={addStep}>
                <Icon name="plus" size={13} /> Add step
              </button>
            </div>
            <div className="card-body steps">
              {form.steps.map((step, i) => (
                <StepRow key={step.key} step={step} index={i} total={form.steps.length} onChange={updateStep} onRemove={removeStep} onMove={moveStep} />
              ))}
            </div>
          </section>
        </div>

        <aside className="card card-pad stack">
          <div className="field">
            <label htmlFor="priority">Priority</label>
            <select id="priority" name="priority" className="select" value={form.priority} onChange={setField}>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {capitalize(p)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="type">Type</label>
            <select id="type" name="type" className="select" value={form.type} onChange={setField}>
              {TYPES.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="status">Status</label>
            <select id="status" name="status" className="select" value={form.status} onChange={setField}>
              {CASE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {capitalize(s)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="assignedTo">Assigned tester</label>
            <select id="assignedTo" name="assignedTo" className="select" value={form.assignedTo} onChange={setField}>
              <option value="">Unassigned</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="tag">Tags</label>
            <div className="row">
              <input
                id="tag"
                className="input"
                value={tagInput}
                placeholder="e.g. checkout"
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    addTag();
                  }
                }}
              />
              <button type="button" className="btn" onClick={addTag}>
                Add
              </button>
            </div>
            <div className="row row-wrap" style={{ gap: 6 }}>
              {form.tags.map((t) => (
                <button key={t} type="button" className="tag" style={{ border: 0, cursor: 'pointer' }} onClick={() => removeTag(t)} title="Remove tag">
                  {t} ×
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span className="label">Suites</span>
            {suites.length ? (
              suites.map((s) => (
                <label key={s.id} className="row" style={{ cursor: 'pointer' }}>
                  <input type="checkbox" className="checkbox" checked={form.suiteIds.includes(s.id)} onChange={() => toggleSuite(s.id)} />
                  {s.name}
                </label>
              ))
            ) : (
              <span className="subtle">No suites in this project yet.</span>
            )}
          </div>
        </aside>
      </div>
    </form>
  );
}

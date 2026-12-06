import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { errorMessage } from '../../api/client';
import { executionsApi } from '../../api/endpoints';
import { RESULT_COLORS } from '../../utils/constants';
import { capitalize, caseKey } from '../../utils/format';
import Icon from '../ui/Icon';
import Modal from '../ui/Modal';

const RESULTS = ['passed', 'failed', 'blocked', 'skipped'];

/**
 * Records a result. Works in two modes:
 *  - `execution` given: fills in a pending slot of a run (PUT)
 *  - only `testCase` given: ad-hoc execution (POST)
 * Lets the tester mark each step, attach evidence and raise a defect on fail.
 */
export default function ExecuteDialog({ testCase, execution, steps = [], onClose, onSaved, onRaiseDefect }) {
  const [status, setStatus] = useState('');
  const [comments, setComments] = useState('');
  const [environment, setEnvironment] = useState(execution?.environment ?? 'staging');
  const [stepResults, setStepResults] = useState(() => steps.map((s) => ({ stepNumber: s.stepNumber, status: 'pending', actualResult: '' })));
  const [files, setFiles] = useState([]);
  const [saving, setSaving] = useState(false);
  const startedAt = useRef(Date.now());

  useEffect(() => {
    startedAt.current = Date.now();
  }, []);

  // when every step is marked, suggest the overall result
  const suggested = useMemo(() => {
    if (!stepResults.length || stepResults.some((s) => s.status === 'pending')) return null;
    if (stepResults.some((s) => s.status === 'failed')) return 'failed';
    if (stepResults.some((s) => s.status === 'blocked')) return 'blocked';
    return 'passed';
  }, [stepResults]);

  const setStep = useCallback((index, field, value) => {
    setStepResults((prev) => prev.map((s, i) => (i === index ? { ...s, [field]: value } : s)));
  }, []);

  const save = async (andRaiseDefect = false) => {
    setSaving(true);
    const body = {
      status,
      comments,
      environment,
      stepResults,
      durationSec: Math.round((Date.now() - startedAt.current) / 1000),
    };
    try {
      const { data } = execution
        ? await executionsApi.update(execution.id, body)
        : await executionsApi.create({ ...body, testCaseId: testCase.id });
      if (files.length) await executionsApi.upload(data.id, files);
      toast.success(`Marked as ${status}`);
      onSaved?.(data);
      onClose();
      if (andRaiseDefect) onRaiseDefect?.(data);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const title = testCase?.title ?? execution?.testCaseTitle;

  return (
    <Modal
      size="lg"
      title={`Execute ${caseKey(testCase?.id ?? execution?.testCaseId)}`}
      subtitle={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          {status === 'failed' && onRaiseDefect && (
            <button className="btn btn-danger" disabled={saving} onClick={() => save(true)}>
              <Icon name="bug" size={14} /> Save & log defect
            </button>
          )}
          <button className="btn btn-primary" disabled={!status || saving} onClick={() => save(false)}>
            {saving ? 'Saving…' : 'Save result'}
          </button>
        </>
      }
    >
      <div className="stack">
        {steps.length > 0 && (
          <div className="stack" style={{ gap: 10 }}>
            <span className="label">Steps</span>
            {steps.map((s, i) => (
              <div key={s.stepNumber} className="card" style={{ padding: 12 }}>
                <div className="row" style={{ alignItems: 'flex-start' }}>
                  <span className="step-num" style={{ marginTop: 0 }}>
                    {s.stepNumber}
                  </span>
                  <div style={{ flex: 1 }}>
                    <div>{s.action}</div>
                    <div className="subtle">Expected: {s.expectedResult}</div>
                  </div>
                  <select
                    className="select select-sm"
                    style={{ width: 120 }}
                    value={stepResults[i]?.status}
                    onChange={(e) => setStep(i, 'status', e.target.value)}
                    aria-label={`Result of step ${s.stepNumber}`}
                  >
                    {['pending', ...RESULTS].map((r) => (
                      <option key={r} value={r}>
                        {capitalize(r)}
                      </option>
                    ))}
                  </select>
                </div>
                {['failed', 'blocked'].includes(stepResults[i]?.status) && (
                  <input
                    className="input input-sm"
                    style={{ marginTop: 8 }}
                    placeholder="What actually happened?"
                    value={stepResults[i].actualResult}
                    onChange={(e) => setStep(i, 'actualResult', e.target.value)}
                  />
                )}
              </div>
            ))}
          </div>
        )}

        <div>
          <div className="row" style={{ marginBottom: 8 }}>
            <span className="label">Overall result *</span>
            {suggested && suggested !== status && (
              <button className="btn btn-ghost btn-sm" onClick={() => setStatus(suggested)}>
                Use suggestion: {suggested}
              </button>
            )}
          </div>
          <div className="row">
            {RESULTS.map((r) => (
              <button key={r} type="button" className="btn result-btn" style={{ '--rc': RESULT_COLORS[r] }} aria-pressed={status === r} onClick={() => setStatus(r)}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: RESULT_COLORS[r] }} />
                {capitalize(r)}
              </button>
            ))}
          </div>
        </div>

        <div className="form-grid">
          <div className="field full">
            <label htmlFor="exec-comments">Comments</label>
            <textarea id="exec-comments" className="textarea" value={comments} onChange={(e) => setComments(e.target.value)} placeholder="Build number, observations, links…" />
          </div>
          <div className="field">
            <label htmlFor="exec-env">Environment</label>
            <input id="exec-env" className="input" value={environment} onChange={(e) => setEnvironment(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="exec-files">Attachments</label>
            <input
              id="exec-files"
              type="file"
              multiple
              className="input"
              style={{ paddingTop: 5 }}
              accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.log,.csv,.json,.zip"
              onChange={(e) => setFiles([...e.target.files].slice(0, 5))}
            />
            <span className="subtle">Up to 5 files, 5 MB each. Images, PDF, logs, CSV, JSON, ZIP.</span>
          </div>
        </div>
      </div>
    </Modal>
  );
}

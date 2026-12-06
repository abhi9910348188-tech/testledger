import { useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { suitesApi } from '../api/endpoints';
import { RunStatusBadge } from '../components/ui/Badges';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/Feedback';
import Icon from '../components/ui/Icon';
import Modal from '../components/ui/Modal';
import { useProject } from '../context/ProjectContext';
import { useApi } from '../hooks/useApi';
import { timeAgo } from '../utils/format';

function SuiteFormDialog({ initial, onClose, onSave }) {
  const [form, setForm] = useState({ name: initial?.name ?? '', description: initial?.description ?? '' });
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      await onSave(form);
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={initial ? 'Edit suite' : 'New test suite'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={busy || form.name.trim().length < 2} onClick={submit}>
            Save
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="field">
          <label htmlFor="s-name">Name</label>
          <input id="s-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="s-desc">Description</label>
          <textarea id="s-desc" className="textarea" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </div>
      </div>
    </Modal>
  );
}

export { SuiteFormDialog };

export default function SuitesPage() {
  const { projectId, currentProject, permissions } = useProject();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const { data, loading, error, refetch } = useApi(() => (projectId ? suitesApi.list(projectId) : Promise.resolve(null)), [projectId]);

  if (!projectId) return <EmptyState icon="folder" title="Select a project first" />;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Test suites</h1>
          <p>Group test cases and run them together · {currentProject?.name}</p>
        </div>
        {permissions.writeCases && (
          <button className="btn btn-primary" onClick={() => setCreating(true)}>
            <Icon name="plus" /> New suite
          </button>
        )}
      </div>

      {error && <ErrorState message={error} onRetry={refetch} />}
      {loading && !data && (
        <div className="grid grid-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} height={150} />
          ))}
        </div>
      )}
      {data && !data.data.length && <EmptyState icon="layers" title="No suites yet">Create a suite to group related test cases.</EmptyState>}

      <div className="grid grid-3">
        {data?.data.map((s) => (
          <Link key={s.id} to={`/suites/${s.id}`} className="card card-pad stack" style={{ color: 'inherit', textDecoration: 'none', gap: 10 }}>
            <div className="row">
              <span className="empty-icon" style={{ width: 34, height: 34 }}>
                <Icon name="layers" />
              </span>
              <div style={{ minWidth: 0 }}>
                <h3 className="truncate">{s.name}</h3>
                <div className="subtle">{s.caseCount} test cases</div>
              </div>
            </div>
            <p className="muted" style={{ margin: 0, minHeight: 42 }}>
              {s.description || 'No description'}
            </p>
            <div className="row subtle">
              {s.lastRun ? (
                <>
                  Last run {timeAgo(s.lastRun.startedAt)} <RunStatusBadge status={s.lastRun.status} />
                </>
              ) : (
                'Never run'
              )}
            </div>
          </Link>
        ))}
      </div>

      {creating && (
        <SuiteFormDialog
          onClose={() => setCreating(false)}
          onSave={async (form) => {
            const { data: suite } = await suitesApi.create({ ...form, projectId });
            toast.success('Suite created');
            navigate(`/suites/${suite.id}`);
          }}
        />
      )}
    </>
  );
}

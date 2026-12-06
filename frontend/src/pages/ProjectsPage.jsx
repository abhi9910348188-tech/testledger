import { useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { projectsApi } from '../api/endpoints';
import Can from '../components/Can';
import { ProjectStatusBadge } from '../components/ui/Badges';
import { EmptyState, Skeleton } from '../components/ui/Feedback';
import Icon from '../components/ui/Icon';
import Modal from '../components/ui/Modal';
import { useProject } from '../context/ProjectContext';
import { PROJECT_STATUSES } from '../utils/constants';
import { capitalize, timeAgo } from '../utils/format';

export function ProjectFormDialog({ initial, onClose, onSave }) {
  const [form, setForm] = useState({
    name: initial?.name ?? '',
    description: initial?.description ?? '',
    version: initial?.version ?? '',
    status: initial?.status ?? 'active',
  });
  const [busy, setBusy] = useState(false);
  const set = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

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
      title={initial ? 'Edit project' : 'New project'}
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
      <div className="form-grid">
        <div className="field full">
          <label htmlFor="p-name">Name</label>
          <input id="p-name" name="name" className="input" value={form.name} onChange={set} />
        </div>
        <div className="field full">
          <label htmlFor="p-desc">Description</label>
          <textarea id="p-desc" name="description" className="textarea" value={form.description} onChange={set} />
        </div>
        <div className="field">
          <label htmlFor="p-version">Version</label>
          <input id="p-version" name="version" className="input" placeholder="e.g. 2.4.0" value={form.version} onChange={set} />
        </div>
        <div className="field">
          <label htmlFor="p-status">Status</label>
          <select id="p-status" name="status" className="select" value={form.status} onChange={set}>
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {capitalize(s.replace('-', ' '))}
              </option>
            ))}
          </select>
        </div>
      </div>
    </Modal>
  );
}

export default function ProjectsPage() {
  const { projects, loading, refreshProjects, setCurrentProjectId, projectId } = useProject();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Projects</h1>
          <p>Projects you are a member of{' '}(admins see all projects).</p>
        </div>
        <Can perform="projects:create">
          <button className="btn btn-primary" onClick={() => setCreating(true)}>
            <Icon name="plus" /> New project
          </button>
        </Can>
      </div>

      {loading && !projects.length && (
        <div className="grid grid-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} height={170} />
          ))}
        </div>
      )}
      {!loading && !projects.length && <EmptyState icon="folder" title="You're not in any projects yet" />}

      <div className="grid grid-3">
        {projects.map((p) => (
          <article key={p.id} className="card card-pad stack" style={{ gap: 12, outline: p.id === projectId ? '2px solid var(--accent)' : undefined }}>
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <h3>
                  <Link to={`/projects/${p.id}`} style={{ color: 'inherit' }}>
                    {p.name}
                  </Link>
                </h3>
                <div className="subtle">
                  {p.version ? `v${p.version} · ` : ''}updated {timeAgo(p.updatedAt)}
                </div>
              </div>
              <ProjectStatusBadge status={p.status} />
            </div>
            <p className="muted" style={{ margin: 0, minHeight: 42 }}>
              {p.description || 'No description'}
            </p>
            <div className="grid grid-4" style={{ gap: 8 }}>
              {[
                ['Cases', p.stats.testCases],
                ['Suites', p.stats.suites],
                ['Members', p.stats.members],
                ['Open bugs', p.stats.openDefects],
              ].map(([label, value]) => (
                <div key={label}>
                  <div style={{ fontWeight: 650, fontSize: 18 }}>{value.toLocaleString()}</div>
                  <div className="subtle">{label}</div>
                </div>
              ))}
            </div>
            <div className="row">
              <button
                className="btn btn-sm"
                onClick={() => {
                  setCurrentProjectId(p.id);
                  navigate('/');
                }}
              >
                Open dashboard
              </button>
              <Link className="btn btn-sm btn-ghost" to={`/projects/${p.id}`}>
                Details & members
              </Link>
            </div>
          </article>
        ))}
      </div>

      {creating && (
        <ProjectFormDialog
          onClose={() => setCreating(false)}
          onSave={async (form) => {
            const { data } = await projectsApi.create(form);
            await refreshProjects();
            setCurrentProjectId(data.id);
            toast.success('Project created');
            navigate(`/projects/${data.id}`);
          }}
        />
      )}
    </>
  );
}

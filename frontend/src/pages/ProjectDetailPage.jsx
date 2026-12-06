import { useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { projectsApi, usersApi } from '../api/endpoints';
import Can from '../components/Can';
import { ProjectStatusBadge, RoleBadge } from '../components/ui/Badges';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { ErrorState, PageLoader } from '../components/ui/Feedback';
import Icon from '../components/ui/Icon';
import Modal from '../components/ui/Modal';
import { useAuth } from '../context/AuthContext';
import { useProject } from '../context/ProjectContext';
import { useApi } from '../hooks/useApi';
import { formatDate, initials } from '../utils/format';
import { ProjectFormDialog } from './ProjectsPage';

function AddMembersDialog({ projectId, existing, onClose, onAdded }) {
  const { data, loading } = useApi(() => usersApi.directory(), []);
  const [selected, setSelected] = useState([]);
  const candidates = (data?.data ?? []).filter((u) => !existing.includes(u.id));

  const submit = async () => {
    try {
      await projectsApi.addMembers(projectId, selected);
      toast.success('Members added');
      onAdded();
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <Modal
      title="Add team members"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={!selected.length} onClick={submit}>
            Add {selected.length || ''}
          </button>
        </>
      }
    >
      {loading ? (
        <PageLoader />
      ) : candidates.length ? (
        <div className="stack" style={{ gap: 6, maxHeight: 360, overflowY: 'auto' }}>
          {candidates.map((u) => (
            <label key={u.id} className="row" style={{ cursor: 'pointer', padding: 6 }}>
              <input
                type="checkbox"
                className="checkbox"
                checked={selected.includes(u.id)}
                onChange={() => setSelected((s) => (s.includes(u.id) ? s.filter((x) => x !== u.id) : [...s, u.id]))}
              />
              <span className="avatar">{initials(u.name)}</span>
              <span style={{ flex: 1 }}>
                {u.name}
                <div className="subtle">{u.email}</div>
              </span>
              <RoleBadge role={u.role} />
            </label>
          ))}
        </div>
      ) : (
        <p className="muted">Everyone is already a member.</p>
      )}
    </Modal>
  );
}

export default function ProjectDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, can } = useAuth();
  const { refreshProjects, setCurrentProjectId } = useProject();
  const [dialog, setDialog] = useState(null);
  const { data, loading, error, refetch } = useApi(() => projectsApi.get(id), [id]);
  const project = data?.data;

  const reload = async () => {
    await refetch();
    refreshProjects();
  };

  const removeMember = async (memberId) => {
    try {
      await projectsApi.removeMember(id, memberId);
      toast.success('Member removed');
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (loading && !project) return <PageLoader />;
  if (error) return <ErrorState message={error} onRetry={refetch} />;
  if (!project) return null;

  const canManage = can('projects:update');

  return (
    <>
      <div className="page-header">
        <div>
          <div className="subtle">
            <Link to="/projects">Projects</Link> / {project.name}
          </div>
          <h1 style={{ marginTop: 4 }}>{project.name}</h1>
          <div className="row" style={{ marginTop: 8 }}>
            <ProjectStatusBadge status={project.status} />
            {project.version && <span className="badge badge-outline">v{project.version}</span>}
            <span className="subtle">
              Created by {project.createdByName ?? '—'} on {formatDate(project.createdAt)}
            </span>
          </div>
        </div>
        <div className="row">
          <button
            className="btn"
            onClick={() => {
              setCurrentProjectId(project.id);
              navigate('/test-cases');
            }}
          >
            View test cases
          </button>
          {canManage && (
            <button className="btn" onClick={() => setDialog('edit')}>
              <Icon name="edit" size={14} /> Edit
            </button>
          )}
          <Can perform="projects:delete">
            <button className="btn btn-danger" onClick={() => setDialog('delete')}>
              <Icon name="trash" size={14} /> Delete
            </button>
          </Can>
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 2fr)', alignItems: 'start' }}>
        <section className="card card-pad stack">
          <h3>About</h3>
          <p className="muted" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
            {project.description || 'No description'}
          </p>
          <dl className="kv">
            <dt>Test cases</dt>
            <dd>{project.stats.testCases.toLocaleString()}</dd>
            <dt>Suites</dt>
            <dd>{project.stats.suites}</dd>
            <dt>Open defects</dt>
            <dd>{project.stats.openDefects}</dd>
            <dt>Last updated</dt>
            <dd>{formatDate(project.updatedAt)}</dd>
          </dl>
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h3>Team members ({project.members.length})</h3>
              <p>Only members can see this project (admins see everything).</p>
            </div>
            <Can perform="projects:manage-members">
              <button className="btn btn-sm" onClick={() => setDialog('members')}>
                <Icon name="plus" size={13} /> Add members
              </button>
            </Can>
          </div>
          <table className="table">
            <tbody>
              {project.members.map((m) => (
                <tr key={m.id}>
                  <td style={{ width: 44 }}>
                    <span className="avatar">{initials(m.name)}</span>
                  </td>
                  <td>
                    <strong>{m.name}</strong>
                    {m.id === user.id && <span className="subtle"> (you)</span>}
                    <div className="subtle">{m.email}</div>
                  </td>
                  <td>
                    <RoleBadge role={m.role} />
                  </td>
                  <td className="subtle">since {formatDate(m.addedAt)}</td>
                  <td style={{ textAlign: 'right' }}>
                    {can('projects:manage-members') && m.id !== user.id && (
                      <button className="btn btn-ghost btn-sm" onClick={() => removeMember(m.id)}>
                        Remove
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      {dialog === 'edit' && (
        <ProjectFormDialog
          initial={project}
          onClose={() => setDialog(null)}
          onSave={async (form) => {
            await projectsApi.update(id, form);
            toast.success('Project updated');
            reload();
          }}
        />
      )}
      {dialog === 'members' && (
        <AddMembersDialog projectId={id} existing={project.members.map((m) => m.id)} onClose={() => setDialog(null)} onAdded={reload} />
      )}
      {dialog === 'delete' && (
        <ConfirmDialog
          danger
          title={`Delete ${project.name}?`}
          message="All test cases, suites, runs, executions and defects in this project will be permanently deleted."
          confirmLabel="Delete project"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            await projectsApi.remove(id);
            await refreshProjects();
            toast.success('Project deleted');
            navigate('/projects');
          }}
        />
      )}
    </>
  );
}

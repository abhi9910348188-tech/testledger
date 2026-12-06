import { lazy, Suspense, useCallback, useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { defectsApi, projectsApi, testCasesApi } from '../api/endpoints';
import DefectDialog from '../components/executions/DefectDialog';
import ExecuteDialog from '../components/executions/ExecuteDialog';
import { CaseStatusBadge, DefectStatusBadge, PriorityBadge, ResultBadge, RoleBadge, SeverityBadge, TypeBadge } from '../components/ui/Badges';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { ErrorState, PageLoader, Spinner } from '../components/ui/Feedback';
import Icon from '../components/ui/Icon';
import { useAuth } from '../context/AuthContext';
import { useProject } from '../context/ProjectContext';
import { useApi } from '../hooks/useApi';
import { caseKey, formatDateTime, initials, timeAgo } from '../utils/format';

// Loaded on demand the first time the History tab is opened
const ExecutionHistory = lazy(() => import('../components/executions/ExecutionHistory'));

const TABS = ['overview', 'history', 'defects', 'comments', 'versions'];

function Comments({ caseId, canComment }) {
  const { data, setData, loading } = useApi(() => testCasesApi.comments(caseId), [caseId]);
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { data: comment } = await testCasesApi.addComment(caseId, body);
      setData((d) => ({ data: [...(d?.data ?? []), comment] }));
      setBody('');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) return <Spinner />;
  return (
    <div className="stack">
      <ul className="timeline">
        {data?.data.map((c) => (
          <li key={c.id}>
            <span className="avatar">{initials(c.userName)}</span>
            <div>
              <div className="row">
                <strong>{c.userName}</strong>
                <RoleBadge role={c.userRole} />
                <span className="subtle">{timeAgo(c.createdAt)}</span>
              </div>
              <div style={{ whiteSpace: 'pre-wrap' }}>{c.body}</div>
            </div>
          </li>
        ))}
        {!data?.data.length && <li className="muted">No comments yet.</li>}
      </ul>
      {canComment && (
        <form onSubmit={submit} className="stack" style={{ gap: 8 }}>
          <textarea className="textarea" placeholder="Add a comment…" value={body} onChange={(e) => setBody(e.target.value)} />
          <button className="btn btn-primary" style={{ alignSelf: 'flex-end' }} disabled={!body.trim() || saving}>
            Comment
          </button>
        </form>
      )}
    </div>
  );
}

function Versions({ caseId }) {
  const { data, loading } = useApi(() => testCasesApi.versions(caseId), [caseId]);
  if (loading) return <Spinner />;
  if (!data?.data.length) return <p className="muted">This is the first version - no edits yet.</p>;
  return (
    <ul className="timeline">
      {data.data.map((v) => (
        <li key={v.id} style={{ flexDirection: 'column', gap: 6 }}>
          <div className="row">
            <span className="badge">v{v.version}</span>
            <span>
              replaced by <strong>{v.changedByName}</strong>
            </span>
            <span className="subtle">{formatDateTime(v.createdAt)}</span>
          </div>
          <div className="row row-wrap subtle" style={{ gap: 12 }}>
            <span>Title: {v.snapshot.title}</span>
            <span>Priority: {v.snapshot.priority}</span>
            <span>Type: {v.snapshot.type}</span>
            <span>Steps: {v.snapshot.steps?.length ?? 0}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

function CaseDefects({ caseId, projectId, refreshKey }) {
  const { data, loading } = useApi(() => defectsApi.list({ projectId, testCaseId: caseId, limit: 50 }), [caseId, projectId, refreshKey]);
  if (loading && !data) return <Spinner />;
  if (!data?.data.length) return <p className="muted">No defects linked to this test case.</p>;
  return (
    <table className="table">
      <tbody>
        {data.data.map((d) => (
          <tr key={d.id}>
            <td className="mono subtle">#{d.id}</td>
            <td>{d.title}</td>
            <td>
              <SeverityBadge severity={d.severity} />
            </td>
            <td>
              <DefectStatusBadge status={d.status} />
            </td>
            <td className="subtle">{timeAgo(d.createdAt)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function TestCaseDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const { permissions } = useProject();
  const [tab, setTab] = useState('overview');
  const [executing, setExecuting] = useState(false);
  const [defectFor, setDefectFor] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const { data, loading, error, refetch } = useApi(() => testCasesApi.get(id), [id]);
  const tc = data?.data;
  const { data: membersRes } = useApi(() => (tc ? projectsApi.members(tc.projectId) : Promise.resolve(null)), [tc?.projectId]);
  const members = (membersRes?.data ?? []).filter((m) => m.role !== 'read-only');

  const afterExecution = useCallback(() => {
    refetch();
    setRefreshKey((k) => k + 1);
  }, [refetch]);

  const assign = async (e) => {
    try {
      await testCasesApi.assign(id, e.target.value ? Number(e.target.value) : null);
      toast.success('Assignment updated');
      refetch();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (loading && !tc) return <PageLoader />;
  if (error) return <ErrorState message={error} onRetry={refetch} />;
  if (!tc) return null;

  return (
    <>
      <div className="page-header">
        <div style={{ minWidth: 0 }}>
          <div className="subtle">
            <Link to="/test-cases">Test cases</Link> / <span className="mono">{caseKey(tc.id)}</span> · v{tc.version}
          </div>
          <h1 style={{ marginTop: 4 }}>{tc.title}</h1>
          <div className="row row-wrap" style={{ marginTop: 10 }}>
            <PriorityBadge priority={tc.priority} />
            <TypeBadge type={tc.type} />
            <CaseStatusBadge status={tc.status} />
            <span className="subtle">Last result</span>
            <ResultBadge status={tc.lastResult} />
            {tc.tags.map((t) => (
              <span key={t} className="tag">
                {t}
              </span>
            ))}
          </div>
        </div>
        <div className="row">
          {/* disabled (not hidden) for roles that can't execute, with a reason */}
          <button
            className="btn btn-primary"
            onClick={() => setExecuting(true)}
            disabled={!permissions.execute || tc.status === 'deprecated'}
            title={!permissions.execute ? 'Your role cannot execute tests' : tc.status === 'deprecated' ? 'Deprecated cases cannot be run' : undefined}
          >
            <Icon name="play" size={14} /> Execute
          </button>
          {permissions.writeCases && (
            <>
              <Link className="btn" to={`/test-cases/${tc.id}/edit`}>
                <Icon name="edit" size={14} /> Edit
              </Link>
              <button className="btn btn-danger btn-icon" onClick={() => setConfirmDelete(true)} aria-label="Delete test case">
                <Icon name="trash" size={14} />
              </button>
            </>
          )}
        </div>
      </div>

      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} className="tab" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t === 'history' ? 'Execution history' : t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 2fr) minmax(260px, 1fr)', alignItems: 'start' }}>
          <div className="stack">
            <section className="card card-pad stack">
              <div>
                <div className="label">Description</div>
                <p style={{ whiteSpace: 'pre-wrap', margin: '4px 0 0' }}>{tc.description || <span className="subtle">No description</span>}</p>
              </div>
              <div className="grid grid-2">
                <div>
                  <div className="label">Pre-conditions</div>
                  <p style={{ whiteSpace: 'pre-wrap', margin: '4px 0 0' }}>{tc.preconditions || <span className="subtle">None</span>}</p>
                </div>
                <div>
                  <div className="label">Post-conditions</div>
                  <p style={{ whiteSpace: 'pre-wrap', margin: '4px 0 0' }}>{tc.postconditions || <span className="subtle">None</span>}</p>
                </div>
              </div>
            </section>
            <section className="card">
              <div className="card-header">
                <h3>Steps ({tc.steps.length})</h3>
              </div>
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 50 }}>#</th>
                    <th>Action</th>
                    <th>Expected result</th>
                  </tr>
                </thead>
                <tbody>
                  {tc.steps.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <span className="step-num" style={{ margin: 0 }}>
                          {s.stepNumber}
                        </span>
                      </td>
                      <td style={{ whiteSpace: 'pre-wrap' }}>{s.action}</td>
                      <td style={{ whiteSpace: 'pre-wrap' }}>{s.expectedResult}</td>
                    </tr>
                  ))}
                  {!tc.steps.length && (
                    <tr>
                      <td colSpan={3} className="muted">
                        No steps documented.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </section>
          </div>

          <aside className="card card-pad">
            <dl className="kv">
              <dt>Assigned to</dt>
              <dd>
                {permissions.assign ? (
                  <select className="select select-sm" value={tc.assignedTo ?? ''} onChange={assign} aria-label="Assign tester">
                    <option value="">Unassigned</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  tc.assignedToName ?? 'Unassigned'
                )}
              </dd>
              <dt>Suites</dt>
              <dd className="row row-wrap" style={{ gap: 4 }}>
                {tc.suites.length
                  ? tc.suites.map((s) => (
                      <Link key={s.id} to={`/suites/${s.id}`} className="badge badge-outline">
                        {s.name}
                      </Link>
                    ))
                  : '—'}
              </dd>
              <dt>Last executed</dt>
              <dd>{tc.lastExecutedAt ? timeAgo(tc.lastExecutedAt) : 'Never'}</dd>
              <dt>Created by</dt>
              <dd>
                {tc.createdByName ?? '—'}
                <div className="subtle">{formatDateTime(tc.createdAt)}</div>
              </dd>
              <dt>Last updated</dt>
              <dd>
                {tc.updatedByName ?? '—'}
                <div className="subtle">{formatDateTime(tc.updatedAt)}</div>
              </dd>
            </dl>
          </aside>
        </div>
      )}

      {tab === 'history' && (
        <section className="card card-pad">
          <Suspense fallback={<Spinner />}>
            <ExecutionHistory testCaseId={tc.id} refreshKey={refreshKey} />
          </Suspense>
        </section>
      )}
      {tab === 'defects' && (
        <section className="card">
          <CaseDefects caseId={tc.id} projectId={tc.projectId} refreshKey={refreshKey} />
        </section>
      )}
      {tab === 'comments' && (
        <section className="card card-pad">
          <Comments caseId={tc.id} canComment={can('testcases:comment')} />
        </section>
      )}
      {tab === 'versions' && (
        <section className="card card-pad">
          <Versions caseId={tc.id} key={tc.version} />
        </section>
      )}

      {executing && (
        <ExecuteDialog
          testCase={tc}
          steps={tc.steps}
          onClose={() => setExecuting(false)}
          onSaved={afterExecution}
          onRaiseDefect={permissions.createDefects ? (execution) => setDefectFor(execution) : undefined}
        />
      )}
      {defectFor && (
        <DefectDialog
          projectId={tc.projectId}
          testCase={tc}
          execution={defectFor}
          members={members}
          onClose={() => setDefectFor(null)}
          onCreated={() => setRefreshKey((k) => k + 1)}
        />
      )}
      {confirmDelete && (
        <ConfirmDialog
          danger
          title={`Delete ${caseKey(tc.id)}?`}
          message="The test case, its steps and its execution history will be permanently removed."
          confirmLabel="Delete"
          onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            await testCasesApi.remove(tc.id);
            toast.success('Test case deleted');
            navigate('/test-cases');
          }}
        />
      )}
    </>
  );
}

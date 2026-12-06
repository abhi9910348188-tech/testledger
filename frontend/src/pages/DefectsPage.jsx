import { useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useSearchParams } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { defectsApi, projectsApi } from '../api/endpoints';
import DefectDialog from '../components/executions/DefectDialog';
import { DefectStatusBadge, SeverityBadge } from '../components/ui/Badges';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/Feedback';
import Icon from '../components/ui/Icon';
import Pagination from '../components/ui/Pagination';
import { useProject } from '../context/ProjectContext';
import { useApi } from '../hooks/useApi';
import { DEFECT_STATUSES, SEVERITIES } from '../utils/constants';
import { capitalize, caseKey, timeAgo } from '../utils/format';

export default function DefectsPage() {
  const { projectId, currentProject, permissions } = useProject();
  const [params] = useSearchParams();
  const focus = Number(params.get('focus'));
  const [status, setStatus] = useState('');
  const [severity, setSeverity] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);

  const { data, loading, error, refetch, setData } = useApi(
    () => (projectId ? defectsApi.list({ projectId, status, severity, page, limit: 25 }) : Promise.resolve(null)),
    [projectId, status, severity, page],
  );
  const { data: membersRes } = useApi(() => (projectId ? projectsApi.members(projectId) : Promise.resolve(null)), [projectId]);
  const members = (membersRes?.data ?? []).filter((m) => m.role !== 'read-only');

  const update = async (defect, changes) => {
    // optimistic update, rolled back if the API refuses
    const previous = data;
    setData((d) => ({ ...d, data: d.data.map((x) => (x.id === defect.id ? { ...x, ...changes } : x)) }));
    try {
      await defectsApi.update(defect.id, changes);
    } catch (err) {
      setData(previous);
      toast.error(errorMessage(err));
    }
  };

  if (!projectId) return <EmptyState icon="folder" title="Select a project first" />;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Defects</h1>
          <p>Bugs found while testing {currentProject?.name}</p>
        </div>
        {permissions.createDefects && (
          <button className="btn btn-primary" onClick={() => setCreating(true)}>
            <Icon name="plus" /> Log defect
          </button>
        )}
      </div>

      <section className="card">
        <div className="filters">
          <select className="select" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Status">
            <option value="">Any status</option>
            {DEFECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {capitalize(s.replace('-', ' '))}
              </option>
            ))}
          </select>
          <select className="select" value={severity} onChange={(e) => { setSeverity(e.target.value); setPage(1); }} aria-label="Severity">
            <option value="">Any severity</option>
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {capitalize(s)}
              </option>
            ))}
          </select>
        </div>
        {error && <ErrorState message={error} onRetry={refetch} />}
        {loading && !data && (
          <div className="stack" style={{ padding: 16 }}>
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} height={40} />
            ))}
          </div>
        )}
        {data && !data.data.length && <EmptyState icon="bug" title="No defects found" />}
        {data?.data.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Defect</th>
                  <th>Severity</th>
                  <th>Status</th>
                  <th>Assignee</th>
                  <th>Reported</th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((d) => (
                  <tr key={d.id} style={d.id === focus ? { background: 'var(--accent-soft)' } : undefined}>
                    <td className="mono subtle">#{d.id}</td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{d.title}</div>
                      {d.testCaseId && (
                        <Link to={`/test-cases/${d.testCaseId}`} className="subtle">
                          {caseKey(d.testCaseId)} · {d.testCaseTitle}
                        </Link>
                      )}
                    </td>
                    <td>
                      {permissions.createDefects ? (
                        <select className="select select-sm" value={d.severity} onChange={(e) => update(d, { severity: e.target.value })} aria-label="Severity">
                          {SEVERITIES.map((s) => (
                            <option key={s} value={s}>
                              {capitalize(s)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <SeverityBadge severity={d.severity} />
                      )}
                    </td>
                    <td>
                      {permissions.createDefects ? (
                        <select className="select select-sm" value={d.status} onChange={(e) => update(d, { status: e.target.value })} aria-label="Status">
                          {DEFECT_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {capitalize(s.replace('-', ' '))}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <DefectStatusBadge status={d.status} />
                      )}
                    </td>
                    <td className="muted">{d.assignedToName ?? '—'}</td>
                    <td className="subtle nowrap">
                      {d.reportedByName}
                      <div>{timeAgo(d.createdAt)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination pagination={data?.pagination} onPageChange={setPage} />
      </section>

      {creating && <DefectDialog projectId={projectId} members={members} onClose={() => setCreating(false)} onCreated={refetch} />}
    </>
  );
}

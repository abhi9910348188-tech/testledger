import { useState } from 'react';
import { Link } from 'react-router-dom';
import { analyticsApi } from '../api/endpoints';
import { RoleBadge } from '../components/ui/Badges';
import { EmptyState, ErrorState, Spinner } from '../components/ui/Feedback';
import Pagination from '../components/ui/Pagination';
import { useProject } from '../context/ProjectContext';
import { useApi } from '../hooks/useApi';
import { caseKey, formatDateTime, initials } from '../utils/format';

const ENTITY_TYPES = ['test_case', 'execution', 'run', 'suite', 'defect', 'project'];

function describe(a) {
  const d = a.details ?? {};
  switch (a.entityType) {
    case 'test_case':
      if (a.action.startsWith('bulk-')) return `${a.action.replace('bulk-', 'bulk ')} on ${d.count} test cases`;
      if (a.action === 'imported') return `imported ${d.imported} test cases from CSV`;
      return (
        <>
          {a.action} <Link to={`/test-cases/${a.entityId}`}>{caseKey(a.entityId)}</Link> {d.title ? `“${d.title}”` : ''}
          {d.fields ? ` (${d.fields.join(', ')})` : ''}
        </>
      );
    case 'execution':
      return (
        <>
          {d.from ? `changed result ${d.from} → ${d.to} on` : `marked ${d.status ?? ''}`}{' '}
          {d.testCaseId && <Link to={`/test-cases/${d.testCaseId}`}>{caseKey(d.testCaseId)}</Link>}
        </>
      );
    case 'run':
      return (
        <>
          {a.action.replace('status-', 'set run to ')} <Link to={`/runs/${a.entityId}`}>{d.name ?? `run #${a.entityId}`}</Link>
        </>
      );
    case 'defect':
      return `${a.action.replace('status-', 'moved defect to ')} defect #${a.entityId} ${d.title ? `“${d.title}”` : ''}`;
    default:
      return `${a.action} ${a.entityType} ${d.name ?? `#${a.entityId ?? ''}`}`;
  }
}

/** Audit trail - every write in the system leaves a row here. */
export default function ActivityPage() {
  const { projectId, currentProject } = useProject();
  const [entityType, setEntityType] = useState('');
  const [page, setPage] = useState(1);
  const { data, loading, error, refetch } = useApi(
    () => analyticsApi.audit({ projectId, entityType, page, limit: 30 }),
    [projectId, entityType, page],
  );

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Activity log</h1>
          <p>Audit trail of every change in {currentProject?.name}</p>
        </div>
        <select className="select" style={{ width: 200 }} value={entityType} onChange={(e) => { setEntityType(e.target.value); setPage(1); }} aria-label="Entity">
          <option value="">All activity</option>
          {ENTITY_TYPES.map((t) => (
            <option key={t} value={t}>
              {t.replace('_', ' ')}
            </option>
          ))}
        </select>
      </div>

      <section className="card">
        {error && <ErrorState message={error} onRetry={refetch} />}
        {loading && !data && <Spinner />}
        {data && !data.data.length && <EmptyState icon="activity" title="No activity yet" />}
        <ul className="timeline" style={{ padding: '0 20px' }}>
          {data?.data.map((a) => (
            <li key={a.id}>
              <span className="avatar">{initials(a.userName ?? '?')}</span>
              <div style={{ flex: 1 }}>
                <div>
                  <strong>{a.userName ?? 'System'}</strong> {describe(a)}
                </div>
                <div className="row subtle">
                  {formatDateTime(a.createdAt)} {a.userRole && <RoleBadge role={a.userRole} />}
                </div>
              </div>
            </li>
          ))}
        </ul>
        <Pagination pagination={data?.pagination} onPageChange={setPage} />
      </section>
    </>
  );
}

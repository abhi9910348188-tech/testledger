import { useState } from 'react';
import { Link } from 'react-router-dom';
import { runsApi } from '../api/endpoints';
import { RunStatusBadge } from '../components/ui/Badges';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/Feedback';
import Pagination from '../components/ui/Pagination';
import { ResultProgress } from '../components/ui/Stats';
import { useProject } from '../context/ProjectContext';
import { useApi } from '../hooks/useApi';
import { formatDateTime } from '../utils/format';

export default function RunsPage() {
  const { projectId, currentProject } = useProject();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const { data, loading, error, refetch } = useApi(
    () => (projectId ? runsApi.list({ projectId, status, page, limit: 20 }) : Promise.resolve(null)),
    [projectId, status, page],
  );

  if (!projectId) return <EmptyState icon="folder" title="Select a project first" />;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Test runs</h1>
          <p>Execution cycles for {currentProject?.name}. Start a run from a suite or by selecting test cases.</p>
        </div>
        <div className="segmented" role="group" aria-label="Status filter">
          {[
            ['', 'All'],
            ['in-progress', 'In progress'],
            ['completed', 'Completed'],
            ['aborted', 'Aborted'],
          ].map(([v, label]) => (
            <button
              key={v}
              aria-pressed={status === v}
              onClick={() => {
                setStatus(v);
                setPage(1);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <section className="card">
        {error && <ErrorState message={error} onRetry={refetch} />}
        {loading && !data && (
          <div className="stack" style={{ padding: 16 }}>
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} height={44} />
            ))}
          </div>
        )}
        {data && !data.data.length && <EmptyState icon="play" title="No runs found" />}
        {data?.data.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Run</th>
                  <th>Suite</th>
                  <th>Status</th>
                  <th style={{ width: '24%' }}>Progress</th>
                  <th>Pass / Fail / Blocked</th>
                  <th>Started</th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link to={`/runs/${r.id}`} style={{ fontWeight: 500 }}>
                        {r.name}
                      </Link>
                      <div className="subtle">by {r.startedByName}</div>
                    </td>
                    <td className="muted">{r.suiteName ?? 'Ad-hoc'}</td>
                    <td>
                      <RunStatusBadge status={r.status} />
                    </td>
                    <td>
                      <ResultProgress progress={r.progress} />
                      <div className="subtle" style={{ marginTop: 4 }}>
                        {r.progress.percent}% · {r.progress.pending} pending
                      </div>
                    </td>
                    <td className="nowrap">
                      {r.progress.passed} / {r.progress.failed} / {r.progress.blocked}
                    </td>
                    <td className="subtle nowrap">{formatDateTime(r.startedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination pagination={data?.pagination} onPageChange={setPage} />
      </section>
    </>
  );
}

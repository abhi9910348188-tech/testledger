import { Link } from 'react-router-dom';
import { executionsApi, testCasesApi } from '../api/endpoints';
import { PriorityBadge, ResultBadge } from '../components/ui/Badges';
import { EmptyState, Spinner } from '../components/ui/Feedback';
import { useProject } from '../context/ProjectContext';
import { useApi } from '../hooks/useApi';
import { caseKey, timeAgo } from '../utils/format';

/** A tester's queue: pending executions in open runs + test cases they own. */
export default function MyWorkPage() {
  const { projectId, currentProject } = useProject();
  const queue = useApi(() => executionsApi.list({ assignedTo: 'me', status: ['pending'], limit: 100 }), []);
  const owned = useApi(
    () => (projectId ? testCasesApi.list({ projectId, assignedTo: 'me', limit: 100, sortBy: 'priority', sortDir: 'desc' }) : Promise.resolve(null)),
    [projectId],
  );
  const recent = useApi(() => (projectId ? executionsApi.list({ projectId, status: ['passed', 'failed', 'blocked', 'skipped'], limit: 8 }) : Promise.resolve(null)), [projectId]);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>My work</h1>
          <p>What's waiting for you across all your projects.</p>
        </div>
      </div>

      <div className="grid grid-2" style={{ alignItems: 'start' }}>
        <section className="card">
          <div className="card-header">
            <div>
              <h3>Waiting to be executed ({queue.data?.pagination.total ?? '…'})</h3>
              <p>Pending executions assigned to you in open runs</p>
            </div>
          </div>
          {queue.loading && !queue.data ? (
            <Spinner />
          ) : queue.data?.data.length ? (
            <table className="table">
              <tbody>
                {queue.data.data.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <Link to={`/runs/${e.runId}`}>{e.testCaseTitle}</Link>
                      <div className="subtle">
                        {caseKey(e.testCaseId)} · {e.runName}
                      </div>
                    </td>
                    <td>
                      <PriorityBadge priority={e.priority} />
                    </td>
                    <td>
                      <Link className="btn btn-sm btn-primary" to={`/runs/${e.runId}`}>
                        Open run
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <EmptyState icon="check" title="All caught up">
              Nothing pending is assigned to you.
            </EmptyState>
          )}
        </section>

        <div className="stack">
          <section className="card">
            <div className="card-header">
              <div>
                <h3>Test cases you own</h3>
                <p>{currentProject?.name}</p>
              </div>
            </div>
            {owned.loading && !owned.data ? (
              <Spinner />
            ) : owned.data?.data.length ? (
              <table className="table">
                <tbody>
                  {owned.data.data.slice(0, 12).map((tc) => (
                    <tr key={tc.id}>
                      <td>
                        <Link to={`/test-cases/${tc.id}`}>{tc.title}</Link>
                        <div className="subtle">{caseKey(tc.id)}</div>
                      </td>
                      <td>
                        <PriorityBadge priority={tc.priority} />
                      </td>
                      <td>
                        <ResultBadge status={tc.lastResult} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <EmptyState title="No test cases assigned to you here" />
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <h3>Latest activity in this project</h3>
            </div>
            <table className="table">
              <tbody>
                {recent.data?.data.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <Link to={`/test-cases/${e.testCaseId}`}>{e.testCaseTitle}</Link>
                      <div className="subtle">
                        {e.executedByName ?? 'Queued'} · {timeAgo(e.executedAt ?? e.createdAt)}
                      </div>
                    </td>
                    <td>
                      <ResultBadge status={e.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      </div>
    </>
  );
}

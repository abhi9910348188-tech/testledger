import { memo, useCallback, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { executionsApi, projectsApi, runsApi } from '../api/endpoints';
import DefectDialog from '../components/executions/DefectDialog';
import ExecuteDialog from '../components/executions/ExecuteDialog';
import { PriorityBadge, ResultBadge, RunStatusBadge } from '../components/ui/Badges';
import { ErrorState, PageLoader } from '../components/ui/Feedback';
import Icon from '../components/ui/Icon';
import { ResultProgress, StatCard } from '../components/ui/Stats';
import { useAuth } from '../context/AuthContext';
import { useProject } from '../context/ProjectContext';
import { useApi } from '../hooks/useApi';
import { RESULT_COLORS } from '../utils/constants';
import { caseKey, formatDateTime, formatDuration } from '../utils/format';

// Memoised row: recording one result only re-renders that row, not all 50+
const ExecutionRow = memo(function ExecutionRow({ execution: e, canExecute, canAssign, members, runOpen, onExecute, onAssign, onDefect }) {
  return (
    <tr>
      <td className="mono subtle">{caseKey(e.testCaseId)}</td>
      <td>
        <Link to={`/test-cases/${e.testCaseId}`}>{e.testCaseTitle}</Link>
        {e.comments && <div className="subtle truncate" style={{ maxWidth: 380 }}>{e.comments}</div>}
      </td>
      <td>
        <PriorityBadge priority={e.priority} />
      </td>
      <td>
        {canAssign && runOpen ? (
          <select className="select select-sm" value={e.assignedTo ?? ''} onChange={(ev) => onAssign(e.id, ev.target.value)} aria-label="Assignee">
            <option value="">Unassigned</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        ) : (
          <span className="muted">{e.assignedToName ?? '—'}</span>
        )}
      </td>
      <td>
        <ResultBadge status={e.status} />
        {e.executedByName && <div className="subtle">{e.executedByName}</div>}
      </td>
      <td className="subtle nowrap">{formatDuration(e.durationSec)}</td>
      <td className="nowrap">
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          {e.status === 'failed' && e.defectCount === 0 && canExecute && (
            <button className="btn btn-sm btn-danger" onClick={() => onDefect(e)} title="Log a defect for this failure">
              <Icon name="bug" size={13} />
            </button>
          )}
          <button
            className={`btn btn-sm ${e.status === 'pending' ? 'btn-primary' : ''}`}
            onClick={() => onExecute(e)}
            disabled={!canExecute || !runOpen}
            title={!canExecute ? 'Your role cannot execute tests' : !runOpen ? 'Run is closed' : undefined}
          >
            {e.status === 'pending' ? 'Execute' : 'Re-test'}
          </button>
        </div>
      </td>
    </tr>
  );
});

export default function RunDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { permissions } = useProject();
  const [filter, setFilter] = useState('all');
  const [active, setActive] = useState(null);
  const [defectFor, setDefectFor] = useState(null);

  const { data, loading, error, refetch } = useApi(() => runsApi.get(id), [id]);
  const run = data?.data;
  const { data: membersRes } = useApi(() => (run ? projectsApi.members(run.projectId) : Promise.resolve(null)), [run?.projectId]);
  const members = useMemo(() => (membersRes?.data ?? []).filter((m) => m.role !== 'read-only'), [membersRes]);

  const visible = useMemo(() => {
    if (!run) return [];
    if (filter === 'pending') return run.executions.filter((e) => e.status === 'pending');
    if (filter === 'mine') return run.executions.filter((e) => e.assignedTo === user.id);
    if (filter === 'failed') return run.executions.filter((e) => ['failed', 'blocked'].includes(e.status));
    return run.executions;
  }, [run, filter, user.id]);

  // Opening the dialog needs the steps, which only the detail endpoint returns
  const openExecute = useCallback(async (execution) => {
    try {
      const { data: full } = await executionsApi.get(execution.id);
      setActive(full);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }, []);

  const assign = useCallback(
    async (executionId, value) => {
      try {
        await executionsApi.assign(executionId, value ? Number(value) : null);
        refetch();
      } catch (err) {
        toast.error(errorMessage(err));
      }
    },
    [refetch],
  );

  const openDefect = useCallback((execution) => setDefectFor(execution), []);

  const setStatus = async (status) => {
    try {
      await runsApi.setStatus(id, status);
      toast.success(`Run ${status.replace('-', ' ')}`);
      refetch();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (loading && !run) return <PageLoader />;
  if (error) return <ErrorState message={error} onRetry={refetch} />;
  if (!run) return null;

  const runOpen = run.status === 'in-progress';
  const { progress } = run;

  return (
    <>
      <div className="page-header">
        <div>
          <div className="subtle">
            <Link to="/runs">Test runs</Link> / #{run.id}
          </div>
          <h1 style={{ marginTop: 4 }}>{run.name}</h1>
          <div className="row" style={{ marginTop: 8 }}>
            <RunStatusBadge status={run.status} />
            {run.suiteName && (
              <Link to={`/suites/${run.suiteId}`} className="badge badge-outline">
                <Icon name="layers" size={11} /> {run.suiteName}
              </Link>
            )}
            <span className="subtle">
              Started by {run.startedByName} · {formatDateTime(run.startedAt)}
              {run.completedAt && ` · closed ${formatDateTime(run.completedAt)}`}
            </span>
          </div>
        </div>
        {permissions.execute && (
          <div className="row">
            {runOpen ? (
              <>
                <button className="btn" onClick={() => setStatus('completed')}>
                  <Icon name="check" size={14} /> Complete
                </button>
                <button className="btn btn-danger" onClick={() => setStatus('aborted')}>
                  Abort
                </button>
              </>
            ) : (
              <button className="btn" onClick={() => setStatus('in-progress')}>
                Reopen
              </button>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-stats" style={{ marginBottom: 16 }}>
        <StatCard label="Progress" value={`${progress.percent}%`} foot={`${progress.total - progress.pending} of ${progress.total} executed`} />
        <StatCard label="Passed" value={progress.passed} color={RESULT_COLORS.passed} />
        <StatCard label="Failed" value={progress.failed} color={RESULT_COLORS.failed} />
        <StatCard label="Blocked" value={progress.blocked} color={RESULT_COLORS.blocked} />
        <StatCard label="Skipped" value={progress.skipped} color={RESULT_COLORS.skipped} />
        <StatCard label="Pending" value={progress.pending} color={RESULT_COLORS.pending} />
      </div>

      <section className="card">
        <div className="card-header">
          <div style={{ flex: 1 }}>
            <ResultProgress progress={progress} height={10} />
          </div>
          <div className="segmented" role="group" aria-label="Filter executions">
            {[
              ['all', 'All'],
              ['pending', 'Pending'],
              ['mine', 'Assigned to me'],
              ['failed', 'Failed/blocked'],
            ].map(([v, label]) => (
              <button key={v} aria-pressed={filter === v} onClick={() => setFilter(v)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Test case</th>
                <th>Priority</th>
                <th>Assignee</th>
                <th>Result</th>
                <th>Time</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {visible.map((e) => (
                <ExecutionRow
                  key={e.id}
                  execution={e}
                  canExecute={permissions.execute}
                  canAssign={permissions.assign}
                  members={members}
                  runOpen={runOpen}
                  onExecute={openExecute}
                  onAssign={assign}
                  onDefect={openDefect}
                />
              ))}
              {!visible.length && (
                <tr>
                  <td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 24 }}>
                    Nothing here.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {active && (
        <ExecuteDialog
          execution={active}
          testCase={{ id: active.testCaseId, title: active.testCaseTitle }}
          steps={active.steps}
          onClose={() => setActive(null)}
          onSaved={refetch}
          onRaiseDefect={permissions.createDefects ? (ex) => setDefectFor(ex) : undefined}
        />
      )}
      {defectFor && (
        <DefectDialog
          projectId={run.projectId}
          testCase={{ id: defectFor.testCaseId, title: defectFor.testCaseTitle }}
          execution={defectFor}
          members={members}
          onClose={() => setDefectFor(null)}
          onCreated={refetch}
        />
      )}
    </>
  );
}

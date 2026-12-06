import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { errorMessage } from '../api/client';
import { projectsApi, suitesApi } from '../api/endpoints';
import ChartCard from '../components/charts/ChartCard';
import StatusPieChart from '../components/charts/StatusPieChart';
import StartRunDialog from '../components/executions/StartRunDialog';
import AddCasesDialog from '../components/testcases/AddCasesDialog';
import { PriorityBadge, ResultBadge, RunStatusBadge, TypeBadge } from '../components/ui/Badges';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { EmptyState, ErrorState, PageLoader, Spinner } from '../components/ui/Feedback';
import Icon from '../components/ui/Icon';
import { ResultProgress, StatCard } from '../components/ui/Stats';
import { useProject } from '../context/ProjectContext';
import { useApi } from '../hooks/useApi';
import { RESULT_COLORS } from '../utils/constants';
import { caseKey, formatDateTime } from '../utils/format';
import { SuiteFormDialog } from './SuitesPage';

function SuiteReport({ suiteId, refreshKey }) {
  const { data, loading, error } = useApi(() => suitesApi.report(suiteId), [suiteId, refreshKey]);
  const report = data?.data;
  const summary = useMemo(
    () =>
      report && {
        ...report.totals,
        pending: report.totals.untested,
        total: report.totals.cases,
      },
    [report],
  );

  if (loading && !report) return <Spinner />;
  if (error) return <ErrorState message={error} />;

  return (
    <div className="stack">
      <div className="grid grid-stats">
        <StatCard label="Cases" value={report.totals.cases} />
        <StatCard label="Pass rate" value={`${report.totals.passRate}%`} foot={`${report.totals.executed} executed`} />
        <StatCard label="Failed" value={report.totals.failed} color={RESULT_COLORS.failed} />
        <StatCard label="Never run" value={report.totals.untested} color={RESULT_COLORS.pending} />
        <StatCard label="Linked defects" value={report.defects.total} foot={`${report.defects.open} open`} />
      </div>
      <div className="grid grid-3">
        <ChartCard title="Latest results" subtitle="Most recent result of each case in the suite">
          <StatusPieChart summary={summary} />
        </ChartCard>
        <section className="card span-2">
          <div className="card-header">
            <h3>Run history</h3>
            <span className="subtle">Generated {formatDateTime(report.generatedAt)}</span>
          </div>
          {report.recentRuns.length ? (
            <table className="table">
              <thead>
                <tr>
                  <th>Run</th>
                  <th>Status</th>
                  <th style={{ width: '30%' }}>Results</th>
                  <th>Pass / Fail / Pending</th>
                </tr>
              </thead>
              <tbody>
                {report.recentRuns.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link to={`/runs/${r.id}`}>{r.name}</Link>
                      <div className="subtle">{formatDateTime(r.startedAt)}</div>
                    </td>
                    <td>
                      <RunStatusBadge status={r.status} />
                    </td>
                    <td>
                      <ResultProgress progress={r} />
                    </td>
                    <td className="nowrap">
                      {r.passed} / {r.failed} / {r.pending}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <EmptyState icon="play" title="This suite has never been run" />
          )}
        </section>
      </div>
    </div>
  );
}

export default function SuiteDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { permissions } = useProject();
  const [tab, setTab] = useState('cases');
  const [dialog, setDialog] = useState(null);
  const [reportKey, setReportKey] = useState(0);

  const { data, loading, error, refetch } = useApi(() => suitesApi.get(id), [id]);
  const suite = data?.data;
  const { data: membersRes } = useApi(() => (suite ? projectsApi.members(suite.projectId) : Promise.resolve(null)), [suite?.projectId]);
  const members = (membersRes?.data ?? []).filter((m) => m.role !== 'read-only');

  const reload = () => {
    refetch();
    setReportKey((k) => k + 1);
  };

  const removeCase = async (caseId) => {
    try {
      await suitesApi.removeCase(id, caseId);
      toast.success('Removed from suite');
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (loading && !suite) return <PageLoader />;
  if (error) return <ErrorState message={error} onRetry={refetch} />;
  if (!suite) return null;

  return (
    <>
      <div className="page-header">
        <div>
          <div className="subtle">
            <Link to="/suites">Test suites</Link> / {suite.name}
          </div>
          <h1 style={{ marginTop: 4 }}>{suite.name}</h1>
          <p>{suite.description}</p>
        </div>
        <div className="row">
          <button
            className="btn btn-primary"
            onClick={() => setDialog('run')}
            disabled={!permissions.execute || !suite.testCases.length}
            title={!permissions.execute ? 'Your role cannot execute tests' : undefined}
          >
            <Icon name="play" size={14} /> Run suite
          </button>
          {permissions.writeCases && (
            <>
              <button className="btn" onClick={() => setDialog('add')}>
                <Icon name="plus" size={14} /> Add cases
              </button>
              <button className="btn btn-icon" onClick={() => setDialog('edit')} aria-label="Edit suite">
                <Icon name="edit" size={14} />
              </button>
              <button className="btn btn-danger btn-icon" onClick={() => setDialog('delete')} aria-label="Delete suite">
                <Icon name="trash" size={14} />
              </button>
            </>
          )}
        </div>
      </div>

      <div className="tabs" role="tablist">
        <button className="tab" role="tab" aria-selected={tab === 'cases'} onClick={() => setTab('cases')}>
          Test cases ({suite.testCases.length})
        </button>
        <button className="tab" role="tab" aria-selected={tab === 'report'} onClick={() => setTab('report')}>
          Suite report
        </button>
      </div>

      {tab === 'cases' && (
        <section className="card">
          {suite.testCases.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Title</th>
                    <th>Priority</th>
                    <th>Type</th>
                    <th>Last result</th>
                    <th>Assignee</th>
                    {permissions.writeCases && <th />}
                  </tr>
                </thead>
                <tbody>
                  {suite.testCases.map((tc) => (
                    <tr key={tc.id}>
                      <td className="mono subtle">{caseKey(tc.id)}</td>
                      <td>
                        <Link to={`/test-cases/${tc.id}`}>{tc.title}</Link>
                      </td>
                      <td>
                        <PriorityBadge priority={tc.priority} />
                      </td>
                      <td>
                        <TypeBadge type={tc.type} />
                      </td>
                      <td>
                        <ResultBadge status={tc.lastResult} />
                      </td>
                      <td className="muted">{tc.assignedToName ?? '—'}</td>
                      {permissions.writeCases && (
                        <td>
                          <button className="btn btn-ghost btn-sm" onClick={() => removeCase(tc.id)}>
                            Remove
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon="list" title="This suite is empty">
              {permissions.writeCases ? 'Use “Add cases” to pick test cases.' : 'A test lead can add test cases to it.'}
            </EmptyState>
          )}
        </section>
      )}

      {tab === 'report' && <SuiteReport suiteId={id} refreshKey={reportKey} />}

      {dialog === 'add' && (
        <AddCasesDialog
          projectId={suite.projectId}
          excludeIds={suite.testCases.map((c) => c.id)}
          onClose={() => setDialog(null)}
          onAdd={async (ids) => {
            const { data: res } = await suitesApi.addCases(id, ids);
            toast.success(`${res.added} cases added`);
            reload();
          }}
        />
      )}
      {dialog === 'run' && (
        <StartRunDialog
          defaultName={`${suite.name} - ${new Date().toLocaleDateString('en-IN')}`}
          members={members}
          caseCount={suite.testCases.filter((c) => c.status !== 'deprecated').length}
          onClose={() => setDialog(null)}
          onStart={async (body) => {
            try {
              const { data: run } = await suitesApi.run(id, body);
              toast.success('Run started');
              navigate(`/runs/${run.id}`);
            } catch (err) {
              toast.error(errorMessage(err));
            }
          }}
        />
      )}
      {dialog === 'edit' && (
        <SuiteFormDialog
          initial={suite}
          onClose={() => setDialog(null)}
          onSave={async (form) => {
            await suitesApi.update(id, form);
            toast.success('Suite updated');
            refetch();
          }}
        />
      )}
      {dialog === 'delete' && (
        <ConfirmDialog
          danger
          title={`Delete “${suite.name}”?`}
          message="The test cases themselves are kept - only the suite and its grouping are removed."
          confirmLabel="Delete suite"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            await suitesApi.remove(id);
            toast.success('Suite deleted');
            navigate('/suites');
          }}
        />
      )}
    </>
  );
}

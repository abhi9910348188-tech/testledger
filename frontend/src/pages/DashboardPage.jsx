import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { analyticsApi } from '../api/endpoints';
import ChartCard from '../components/charts/ChartCard';
import DensityChart from '../components/charts/DensityChart';
import StackedResultBarChart from '../components/charts/StackedResultBarChart';
import StatusPieChart from '../components/charts/StatusPieChart';
import TesterChart from '../components/charts/TesterChart';
import TrendLineChart from '../components/charts/TrendLineChart';
import { RunStatusBadge, SeverityBadge } from '../components/ui/Badges';
import { EmptyState, ErrorState, Skeleton } from '../components/ui/Feedback';
import Icon from '../components/ui/Icon';
import { Meter, StatCard } from '../components/ui/Stats';
import { useProject } from '../context/ProjectContext';
import { useApi } from '../hooks/useApi';
import { RESULT_COLORS, TYPE_LABELS } from '../utils/constants';
import { capitalize, timeAgo } from '../utils/format';

const PERIODS = [7, 30, 90];

const resultColumns = (key, label) => [
  { key, label, format: (v) => TYPE_LABELS[v] ?? capitalize(v) },
  { key: 'total', label: 'Total' },
  { key: 'passed', label: 'Passed' },
  { key: 'failed', label: 'Failed' },
  { key: 'blocked', label: 'Blocked' },
  { key: 'pending', label: 'Pending' },
  { key: 'passRate', label: 'Pass %', format: (v) => `${v}%` },
];

export default function DashboardPage() {
  const { projectId, currentProject, loading: projectsLoading } = useProject();
  const [days, setDays] = useState(30);

  const { data, loading, error, refetch } = useApi(
    () => (projectId ? analyticsApi.dashboard(projectId, days) : Promise.resolve(null)),
    [projectId, days],
  );
  const dash = data?.data;

  // Derived numbers - memoised so re-renders (theme toggle, hover) don't redo them
  const insights = useMemo(() => {
    if (!dash) return null;
    const half = Math.floor(dash.trends.length / 2);
    const rate = (rows) => {
      const p = rows.reduce((s, r) => s + r.passed, 0);
      const f = rows.reduce((s, r) => s + r.failed + r.blocked, 0);
      return p + f ? (p / (p + f)) * 100 : 0;
    };
    const firstHalf = rate(dash.trends.slice(0, half));
    const secondHalf = rate(dash.trends.slice(half));
    const executionsInPeriod = dash.trends.reduce((s, r) => s + r.total, 0);
    const riskiest = [...dash.byPriority].filter((p) => p.total).sort((a, b) => b.failRate - a.failRate)[0];
    return {
      trendDelta: Number((secondHalf - firstHalf).toFixed(1)),
      executionsInPeriod,
      perDay: (executionsInPeriod / dash.trends.length).toFixed(1),
      riskiest,
    };
  }, [dash]);

  if (!projectsLoading && !projectId) {
    return (
      <EmptyState icon="folder" title="No projects yet" action={<Link className="btn btn-primary" to="/projects">Go to projects</Link>}>
        Create a project or ask an admin to add you to one.
      </EmptyState>
    );
  }

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Dashboard</h1>
          <p>{currentProject ? `${currentProject.name} · last ${days} days` : 'Loading…'}</p>
        </div>
        <div className="row">
          {data?.cacheHeader && (
            <span
              className="badge"
              title="Analytics are cached in Redis for 15 minutes and invalidated whenever results change"
            >
              <Icon name="zap" size={12} />
              {data.cacheHeader === 'HIT' ? 'Served from cache' : 'Fresh from database'} · {data.responseTime}
            </span>
          )}
          <div className="segmented" role="group" aria-label="Time range">
            {PERIODS.map((p) => (
              <button key={p} aria-pressed={days === p} onClick={() => setDays(p)}>
                {p}d
              </button>
            ))}
          </div>
          <button className="btn btn-icon" onClick={refetch} aria-label="Refresh">
            <Icon name="refresh" />
          </button>
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={refetch} />}

      {!dash && loading && (
        <div className="grid grid-stats">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} height={96} />
          ))}
        </div>
      )}

      {dash && (
        <div className="stack" style={{ opacity: loading ? 0.6 : 1, transition: 'opacity .15s' }}>
          <div className="grid grid-stats">
            <StatCard label="Test cases" value={dash.summary.total} foot={`${dash.coverage.drafts} drafts excluded`} />
            <StatCard label="Passed" value={dash.summary.passed} color={RESULT_COLORS.passed} foot={`${dash.summary.passRate}% of executed`} />
            <StatCard label="Failed" value={dash.summary.failed} color={RESULT_COLORS.failed} />
            <StatCard label="Blocked" value={dash.summary.blocked} color={RESULT_COLORS.blocked} />
            <StatCard label="Pending" value={dash.summary.pending} color={RESULT_COLORS.pending} foot="Not run / queued in a run" />
            <StatCard
              label="Pass rate trend"
              value={`${insights.trendDelta > 0 ? '+' : ''}${insights.trendDelta}%`}
              foot="2nd half vs 1st half of period"
            />
            <StatCard label="Open defects" value={dash.defects.open} foot={`${dash.defects.total} total`} />
          </div>

          <div className="grid grid-3">
            <ChartCard
              title="Execution status"
              subtitle="Latest result of each active test case"
              table={{
                columns: [
                  { key: 'k', label: 'Status', format: capitalize },
                  { key: 'v', label: 'Cases' },
                ],
                rows: ['passed', 'failed', 'blocked', 'skipped', 'pending'].map((k) => ({ k, v: dash.summary[k] })),
              }}
            >
              <StatusPieChart summary={dash.summary} />
            </ChartCard>
            <ChartCard
              className="span-2"
              title="Execution trend"
              subtitle={`${insights.executionsInPeriod} executions · ${insights.perDay}/day on average`}
              table={{
                columns: [
                  { key: 'date', label: 'Date' },
                  { key: 'passed', label: 'Passed' },
                  { key: 'failed', label: 'Failed' },
                  { key: 'blocked', label: 'Blocked' },
                  { key: 'passRate', label: 'Pass %', format: (v) => `${v}%` },
                ],
                rows: [...dash.trends].reverse(),
              }}
            >
              <TrendLineChart data={dash.trends} />
            </ChartCard>
          </div>

          <div className="grid grid-2">
            <ChartCard
              title="Results by priority"
              subtitle={insights.riskiest ? `Highest fail rate: ${insights.riskiest.priority} (${insights.riskiest.failRate}%)` : undefined}
              table={{ columns: resultColumns('priority', 'Priority'), rows: dash.byPriority }}
            >
              <StackedResultBarChart data={dash.byPriority} categoryKey="priority" />
            </ChartCard>
            <ChartCard title="Results by test type" table={{ columns: resultColumns('type', 'Type'), rows: dash.byType }}>
              <StackedResultBarChart data={dash.byType} categoryKey="type" labels={TYPE_LABELS} />
            </ChartCard>
          </div>

          <div className="grid grid-2">
            <ChartCard
              title="Progress by tester"
              subtitle={`Executions in the last ${days} days`}
              table={{
                columns: [
                  { key: 'name', label: 'Tester' },
                  { key: 'executed', label: 'Executed' },
                  { key: 'passed', label: 'Passed' },
                  { key: 'failed', label: 'Failed' },
                  { key: 'pendingAssigned', label: 'Pending' },
                  { key: 'completion', label: 'Completion', format: (v) => `${v}%` },
                ],
                rows: dash.testers,
              }}
            >
              {dash.testers.length ? <TesterChart testers={dash.testers} /> : <EmptyState title="No testers in this project" />}
            </ChartCard>

            <section className="card chart-card">
              <div className="card-header">
                <div>
                  <h3>Test coverage</h3>
                  <p>Share of {dash.coverage.activeCases} active test cases</p>
                </div>
              </div>
              <div className="card-body stack">
                {[
                  ['Executed at least once', dash.coverage.executionCoverage],
                  [`Executed in last ${days} days`, dash.coverage.periodCoverage],
                  ['Included in a suite', dash.coverage.suiteCoverage],
                  ['Has documented steps', dash.coverage.stepCoverage],
                  ['Assigned to a tester', dash.coverage.assignmentCoverage],
                ].map(([label, value]) => (
                  <div key={label}>
                    <div className="row" style={{ marginBottom: 6 }}>
                      <span>{label}</span>
                      <span className="spacer" />
                      <strong>{value}%</strong>
                    </div>
                    <Meter value={value} />
                  </div>
                ))}
              </div>
            </section>
          </div>

          <div className="grid grid-3">
            <ChartCard
              className="span-2"
              title="Defect density by test type"
              subtitle={`${dash.defects.densityPer100Executed} defects per 100 executed cases · ${dash.defects.densityPerCase} per case overall`}
              table={{
                columns: [
                  { key: 'type', label: 'Type', format: (v) => TYPE_LABELS[v] },
                  { key: 'cases', label: 'Cases' },
                  { key: 'defects', label: 'Defects' },
                  { key: 'density', label: 'Per case' },
                ],
                rows: dash.defects.densityByType,
              }}
            >
              <DensityChart data={dash.defects.densityByType} />
            </ChartCard>

            <section className="card chart-card">
              <div className="card-header">
                <div>
                  <h3>Defects by severity</h3>
                  <p>
                    {dash.defects.open} open · {dash.defects.closed} resolved/closed
                  </p>
                </div>
                <Link to="/defects" className="btn btn-sm">
                  View all
                </Link>
              </div>
              <div className="card-body stack" style={{ gap: 14 }}>
                {dash.defects.bySeverity.map((s) => (
                  <div key={s.severity}>
                    <div className="row" style={{ marginBottom: 6 }}>
                      <SeverityBadge severity={s.severity} />
                      <span className="spacer" />
                      <span className="subtle">{s.open} open</span>
                      <strong>{s.total}</strong>
                    </div>
                    <Meter value={dash.defects.total ? (s.total / dash.defects.total) * 100 : 0} color="var(--st-failed)" />
                  </div>
                ))}
              </div>
            </section>
          </div>

          <section className="card">
            <div className="card-header">
              <h3>Recent test runs</h3>
              <Link to="/runs" className="btn btn-sm">
                All runs
              </Link>
            </div>
            {dash.recentRuns.length ? (
              <table className="table">
                <tbody>
                  {dash.recentRuns.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <Link to={`/runs/${r.id}`}>{r.name}</Link>
                        <div className="subtle">started {timeAgo(r.startedAt)}</div>
                      </td>
                      <td>
                        <RunStatusBadge status={r.status} />
                      </td>
                      <td style={{ width: '35%' }}>
                        <Meter value={r.percent} color="var(--st-passed)" />
                      </td>
                      <td className="nowrap subtle">
                        {r.done}/{r.total} done · {r.failed} failed
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <EmptyState icon="play" title="No runs yet">
                Start one from a test suite.
              </EmptyState>
            )}
          </section>
        </div>
      )}
    </>
  );
}

import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { errorMessage } from '../api/client';
import { analyticsApi } from '../api/endpoints';
import ChartCard from '../components/charts/ChartCard';
import { ChartTooltip, Legend } from '../components/charts/ChartParts';
import { useChartColors } from '../components/charts/chartTheme';
import { ErrorState, Spinner } from '../components/ui/Feedback';
import Icon from '../components/ui/Icon';
import { StatCard } from '../components/ui/Stats';
import { useAuth } from '../context/AuthContext';
import { useProject } from '../context/ProjectContext';
import { useApi } from '../hooks/useApi';
import { formatBytes } from '../utils/format';

const NS_LABELS = {
  analytics: 'Dashboard analytics (15 min TTL)',
  suites: 'Suite lists (30 min TTL)',
  projects: 'Project metadata (1 h TTL)',
};

const RATE_LIMITS = [
  ['Auth (login / register)', '5 failed attempts / 15 min'],
  ['Test case CRUD', '100 / hour'],
  ['Test execution', '200 / hour'],
  ['Analytics', '50 / hour'],
  ['Everything else', '1000 / 15 min'],
];

function BenchmarkChart({ result }) {
  const c = useChartColors();
  const rows = [
    { name: 'PostgreSQL (no cache)', ms: result.uncachedAvgMs, fill: c.series2 },
    { name: `${result.backend === 'redis' ? 'Redis' : 'Memory'} cache`, ms: result.cachedAvgMs, fill: c.series1 },
  ];
  return (
    <div className="stack" style={{ gap: 12 }}>
      <Legend items={rows.map((r) => ({ label: r.name, color: r.fill, value: `${r.ms} ms` }))} />
      <div className="chart-box" style={{ height: 200 }}>
        <ResponsiveContainer>
          <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 48 }}>
            <CartesianGrid stroke={c.grid} horizontal={false} />
            <XAxis type="number" unit=" ms" tickLine={false} axisLine={false} />
            <YAxis type="category" dataKey="name" width={150} tickLine={false} axisLine={false} />
            <Tooltip cursor={{ fill: c.grid, opacity: 0.5 }} content={<ChartTooltip valueFormatter={(v) => `${v} ms avg`} />} />
            <Bar dataKey="ms" name="Average" radius={[0, 4, 4, 0]} maxBarSize={30} isAnimationActive={false}>
              {rows.map((r) => (
                <Cell key={r.name} fill={r.fill} />
              ))}
              <LabelList dataKey="ms" position="right" formatter={(v) => `${v} ms`} style={{ fill: c.axis, fontSize: 12 }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export default function PerformancePage() {
  const { projectId } = useProject();
  const { user } = useAuth();
  const { data, loading, error, refetch } = useApi(() => analyticsApi.cacheMetrics(), []);
  const [bench, setBench] = useState(null);
  const [running, setRunning] = useState(false);
  const metrics = data?.data;

  // What the browser actually downloaded - shows route-level code splitting at work
  const bundle = useMemo(() => {
    const scripts = performance.getEntriesByType('resource').filter((r) => r.initiatorType === 'script' || r.name.endsWith('.js'));
    const nav = performance.getEntriesByType('navigation')[0];
    return {
      chunks: scripts.length,
      bytes: scripts.reduce((s, r) => s + (r.transferSize || 0), 0),
      domReady: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
    };
    // re-read whenever metrics refresh (user has navigated around by then)
  }, [metrics]); // eslint-disable-line react-hooks/exhaustive-deps

  const runBenchmark = async () => {
    setRunning(true);
    try {
      const { data: result } = await analyticsApi.benchmark(projectId);
      setBench(result);
      refetch();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setRunning(false);
    }
  };

  const reset = async () => {
    await analyticsApi.resetCacheStats();
    setBench(null);
    refetch();
  };

  if (loading && !metrics) return <Spinner />;
  if (error) return <ErrorState message={error} onRetry={refetch} />;

  const t = metrics.totals;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Performance</h1>
          <p>
            Live caching statistics since {new Date(metrics.since).toLocaleString('en-IN')} · cache backend: <strong>{metrics.backend}</strong>
          </p>
        </div>
        <div className="row">
          <button className="btn" onClick={refetch}>
            <Icon name="refresh" /> Refresh
          </button>
          {user.role === 'admin' && (
            <button className="btn" onClick={reset}>
              Reset counters
            </button>
          )}
          <button className="btn btn-primary" onClick={runBenchmark} disabled={running || !projectId}>
            <Icon name="zap" /> {running ? 'Benchmarking…' : 'Run cache benchmark'}
          </button>
        </div>
      </div>

      <div className="stack">
        <div className="grid grid-stats">
          <StatCard label="Cache hit rate" value={`${t.hitRate}%`} foot={`${t.hits} hits / ${t.misses} misses`} />
          <StatCard label="Avg response (hit)" value={t.avgHitMs !== null ? `${t.avgHitMs} ms` : '—'} foot="Read from cache" />
          <StatCard label="Avg response (miss)" value={t.avgMissMs !== null ? `${t.avgMissMs} ms` : '—'} foot="Query Postgres + write cache" />
          <StatCard label="Speed-up" value={t.speedup ? `${t.speedup}×` : '—'} foot="miss time ÷ hit time" />
          <StatCard label="Invalidations" value={t.invalidations} foot="Triggered by data changes" />
          <StatCard
            label="Redis"
            value={metrics.redis.connected ? `${metrics.redis.keys} keys` : 'offline'}
            foot={metrics.redis.connected ? `${metrics.redis.usedMemory} used` : 'Falling back to in-memory cache'}
          />
        </div>

        <div className="grid grid-2">
          <ChartCard
            title="Cache benchmark"
            subtitle="Builds the 30-day dashboard 5 times straight from Postgres, then reads it 5 times from cache"
            table={
              bench && {
                columns: [
                  { key: 'run', label: 'Run' },
                  { key: 'db', label: 'Postgres (ms)' },
                  { key: 'cache', label: 'Cache (ms)' },
                ],
                rows: bench.uncachedRuns.map((db, i) => ({ run: i + 1, db, cache: bench.cachedRuns[i] })),
              }
            }
          >
            {bench ? (
              <>
                <BenchmarkChart result={bench} />
                <div className="alert alert-info" style={{ marginTop: 12 }}>
                  The cached read was <strong>{bench.speedup}× faster</strong> ({bench.uncachedAvgMs} ms → {bench.cachedAvgMs} ms).
                </div>
              </>
            ) : (
              <div className="empty">
                <div className="empty-icon">
                  <Icon name="zap" size={20} />
                </div>
                Click “Run cache benchmark” to measure the current project.
              </div>
            )}
          </ChartCard>

          <section className="card">
            <div className="card-header">
              <div>
                <h3>By cache namespace</h3>
                <p>Every cached endpoint also returns an X-Cache: HIT/MISS header</p>
              </div>
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Hits</th>
                  <th>Misses</th>
                  <th>Hit rate</th>
                  <th>Hit / miss ms</th>
                </tr>
              </thead>
              <tbody>
                {metrics.namespaces.map((n) => (
                  <tr key={n.name}>
                    <td>{NS_LABELS[n.name] ?? n.name}</td>
                    <td>{n.hits}</td>
                    <td>{n.misses}</td>
                    <td>
                      <strong>{n.hitRate}%</strong>
                    </td>
                    <td className="nowrap subtle">
                      {n.avgHitMs ?? '—'} / {n.avgMissMs ?? '—'}
                    </td>
                  </tr>
                ))}
                {!metrics.namespaces.length && (
                  <tr>
                    <td colSpan={5} className="muted">
                      No cached reads yet - open the dashboard or suites page.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
        </div>

        <div className="grid grid-3">
          <section className="card card-pad stack">
            <h3>Rate limits</h3>
            <dl className="kv" style={{ gridTemplateColumns: '1fr auto' }}>
              {RATE_LIMITS.map(([k, v]) => (
                <div key={k} style={{ display: 'contents' }}>
                  <dt>{k}</dt>
                  <dd>
                    <strong>{v}</strong>
                  </dd>
                </div>
              ))}
            </dl>
            <span className="subtle">Counted per user + IP in Redis, so limits hold across server instances.</span>
          </section>
          <section className="card card-pad stack">
            <h3>Frontend loading</h3>
            <dl className="kv" style={{ gridTemplateColumns: '1fr auto' }}>
              <dt>JS chunks loaded so far</dt>
              <dd>
                <strong>{bundle.chunks}</strong>
              </dd>
              <dt>Transferred</dt>
              <dd>
                <strong>{formatBytes(bundle.bytes)}</strong>
              </dd>
              <dt>DOM ready</dt>
              <dd>
                <strong>{bundle.domReady ? `${bundle.domReady} ms` : '—'}</strong>
              </dd>
            </dl>
            <span className="subtle">Each page is a separate chunk (React.lazy) - visit more pages and refresh to see the count grow.</span>
          </section>
          <section className="card card-pad stack">
            <h3>Other optimisations</h3>
            <ul className="muted" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
              <li>Virtualised test case list (react-window) - try the Performance Sandbox project with 2,000 cases</li>
              <li>Server-side pagination up to 500 rows per page</li>
              <li>Lazy-loaded execution history & dialogs</li>
              <li>Single dashboard request instead of 7</li>
              <li>GIN indexes for tags & full-text search</li>
              <li>gzip compression on API responses</li>
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}

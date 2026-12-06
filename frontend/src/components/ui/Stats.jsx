import { RESULT_COLORS } from '../../utils/constants';

export function StatCard({ label, value, foot, color }) {
  return (
    <div className="card stat">
      <div className="stat-label">
        {color && <span style={{ width: 8, height: 8, borderRadius: 2, background: color }} aria-hidden />}
        {label}
      </div>
      <div className="stat-value">{value}</div>
      {foot && <div className="stat-foot">{foot}</div>}
    </div>
  );
}

/** Segmented progress bar for run results. */
export function ResultProgress({ progress, height = 8 }) {
  const { total } = progress;
  const order = ['passed', 'failed', 'blocked', 'skipped'];
  return (
    <div className="progress" style={{ height }} role="img" aria-label={`${progress.percent ?? 0}% executed`}>
      {total > 0 &&
        order
          .filter((k) => progress[k] > 0)
          .map((k) => (
            <span key={k} title={`${k}: ${progress[k]}`} style={{ width: `${(progress[k] / total) * 100}%`, background: RESULT_COLORS[k] }} />
          ))}
    </div>
  );
}

export function Meter({ value, color = 'var(--accent)' }) {
  return (
    <div className="progress" style={{ height: 6 }}>
      <span style={{ width: `${Math.min(100, value)}%`, background: color }} />
    </div>
  );
}

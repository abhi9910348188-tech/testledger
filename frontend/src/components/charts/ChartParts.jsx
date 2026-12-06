export function ChartTooltip({ active, payload, label, labelFormatter, valueFormatter = (v) => v }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      {label !== undefined && <div className="t-title">{labelFormatter ? labelFormatter(label) : label}</div>}
      {payload.map((p) => (
        <div key={p.dataKey ?? p.name} className="t-row">
          <span className="row" style={{ gap: 6 }}>
            <i style={{ '--c': p.color ?? p.payload?.fill }} />
            {p.name}
          </span>
          <strong>{valueFormatter(p.value, p)}</strong>
        </div>
      ))}
    </div>
  );
}

export function Legend({ items }) {
  return (
    <div className="legend" role="list">
      {items.map((item) => (
        <span key={item.label} role="listitem">
          <i style={{ '--c': item.color }} />
          {item.label}
          {item.value !== undefined && <strong style={{ color: 'var(--text)' }}>{item.value}</strong>}
        </span>
      ))}
    </div>
  );
}

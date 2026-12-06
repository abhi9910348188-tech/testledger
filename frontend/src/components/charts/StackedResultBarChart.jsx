import { memo } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { capitalize } from '../../utils/format';
import { ChartTooltip, Legend } from './ChartParts';
import { RESULT_KEYS, RESULT_LABELS, useChartColors } from './chartTheme';

/** Result mix per category (priority or type) as stacked bars. */
function StackedResultBarChart({ data, categoryKey, labels = {} }) {
  const c = useChartColors();
  const rows = data.map((d) => ({ ...d, label: labels[d[categoryKey]] ?? capitalize(d[categoryKey]) }));

  return (
    <div className="stack" style={{ gap: 12 }}>
      <Legend items={RESULT_KEYS.map((k) => ({ label: RESULT_LABELS[k], color: c[k] }))} />
      <div className="chart-box">
        <ResponsiveContainer>
          <BarChart data={rows} margin={{ top: 8, right: 8, left: -18, bottom: 0 }} barCategoryGap="30%">
            <CartesianGrid stroke={c.grid} vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: c.grid }} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
            <Tooltip
              cursor={{ fill: c.grid, opacity: 0.5 }}
              content={
                <ChartTooltip
                  valueFormatter={(v, p) => (p.dataKey === 'passed' ? `${v} · ${p.payload.passRate}% pass` : p.dataKey === 'failed' ? `${v} · ${p.payload.failRate}% fail` : v)}
                />
              }
            />
            {RESULT_KEYS.map((k) => (
              // 2px surface-coloured stroke separates the stacked segments
              <Bar key={k} dataKey={k} name={RESULT_LABELS[k]} stackId="r" fill={c[k]} stroke={c.surface} strokeWidth={2} maxBarSize={44} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export default memo(StackedResultBarChart);

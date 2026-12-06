import { memo, useMemo } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { ChartTooltip, Legend } from './ChartParts';
import { RESULT_KEYS, RESULT_LABELS, useChartColors } from './chartTheme';

function StatusPieChart({ summary }) {
  const colors = useChartColors();
  const data = useMemo(
    () => RESULT_KEYS.map((k) => ({ key: k, name: RESULT_LABELS[k], value: summary[k] ?? 0 })).filter((d) => d.value > 0),
    [summary],
  );

  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="chart-box" style={{ position: 'relative' }}>
        <ResponsiveContainer>
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius="62%"
              outerRadius="90%"
              paddingAngle={0}
              stroke={colors.surface}
              strokeWidth={2}
              isAnimationActive={false}
            >
              {data.map((d) => (
                <Cell key={d.key} fill={colors[d.key]} />
              ))}
            </Pie>
            <Tooltip content={<ChartTooltip valueFormatter={(v) => `${v} (${((v / summary.total) * 100).toFixed(1)}%)`} />} />
          </PieChart>
        </ResponsiveContainer>
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none', textAlign: 'center' }}>
          <div>
            <div style={{ fontSize: 26, fontWeight: 650 }}>{summary.passRate}%</div>
            <div className="subtle">pass rate</div>
          </div>
        </div>
      </div>
      <Legend items={RESULT_KEYS.map((k) => ({ label: RESULT_LABELS[k], color: colors[k], value: summary[k] ?? 0 }))} />
    </div>
  );
}

export default memo(StatusPieChart);

import { memo, useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartTooltip, Legend } from './ChartParts';
import { useChartColors } from './chartTheme';

function TesterChart({ testers }) {
  const c = useChartColors();
  const rows = useMemo(
    () =>
      testers.map((t) => ({
        name: t.name.split(' ')[0],
        passed: t.passed,
        failed: t.failed,
        other: Math.max(0, t.executed - t.passed - t.failed),
        pending: t.pendingAssigned,
      })),
    [testers],
  );
  const series = [
    { key: 'passed', label: 'Passed', color: c.passed },
    { key: 'failed', label: 'Failed', color: c.failed },
    { key: 'other', label: 'Blocked / skipped', color: c.skipped },
    { key: 'pending', label: 'Still assigned', color: c.pending },
  ];

  return (
    <div className="stack" style={{ gap: 12 }}>
      <Legend items={series} />
      <div className="chart-box">
        <ResponsiveContainer>
          <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }} barCategoryGap="28%">
            <CartesianGrid stroke={c.grid} horizontal={false} />
            <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} />
            <YAxis type="category" dataKey="name" width={64} tickLine={false} axisLine={false} />
            <Tooltip cursor={{ fill: c.grid, opacity: 0.5 }} content={<ChartTooltip />} />
            {series.map((s, i) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stackId="t"
                fill={s.color}
                stroke={c.surface}
                strokeWidth={2}
                maxBarSize={22}
                radius={i === series.length - 1 ? [0, 4, 4, 0] : 0}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export default memo(TesterChart);

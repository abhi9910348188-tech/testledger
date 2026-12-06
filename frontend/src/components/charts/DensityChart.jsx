import { memo } from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { TYPE_LABELS } from '../../utils/constants';
import { ChartTooltip } from './ChartParts';
import { useChartColors } from './chartTheme';

/** Defects per test case, by test type (single series - no legend needed). */
function DensityChart({ data }) {
  const c = useChartColors();
  const rows = data.map((d) => ({ ...d, label: TYPE_LABELS[d.type] }));
  return (
    <div className="chart-box" style={{ height: 220 }}>
      <ResponsiveContainer>
        <BarChart data={rows} margin={{ top: 18, right: 8, left: -18, bottom: 0 }} barCategoryGap="35%">
          <CartesianGrid stroke={c.grid} vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: c.grid }} />
          <YAxis tickLine={false} axisLine={false} />
          <Tooltip
            cursor={{ fill: c.grid, opacity: 0.5 }}
            content={<ChartTooltip valueFormatter={(v, p) => `${v} (${p.payload.defects} defects / ${p.payload.cases} cases)`} />}
          />
          <Bar dataKey="density" name="Defects per case" fill={c.series1} radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false}>
            <LabelList dataKey="density" position="top" style={{ fill: c.axis, fontSize: 11 }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export default memo(DensityChart);

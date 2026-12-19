"use client";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const COLORS = { royal: "#2478C5", gold: "#E7AD24", sky: "#4DA3DF", navy: "#123B63", slate: "#718096", danger: "#C62828", success: "#15803D" };
const peso = (v: number) => `₱${Number(v).toLocaleString("en-PH", { maximumFractionDigits: 0 })}`;
const shortDate = (d: string) => {
  const dt = new Date(`${d.slice(0, 10)}T12:00:00+08:00`);
  return new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" }).format(dt);
};
const tooltipStyle = { borderRadius: 12, border: "1px solid #E2E8F0", boxShadow: "0 8px 24px -12px rgba(18,59,99,.3)", fontSize: 12 };

export function MoneyAreaChart({ data, series }: { data: Record<string, number | string>[]; series: { key: string; label: string; color: keyof typeof COLORS }[] }) {
  if (!data.length) return <EmptyChart />;
  return (
    <div className="h-72 w-full" role="img" aria-label={`Chart of ${series.map((s) => s.label).join(" and ")}`}>
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`g-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={COLORS[s.color]} stopOpacity={0.28} />
                <stop offset="100%" stopColor={COLORS[s.color]} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid stroke="#EEF2F7" vertical={false} />
          <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fontSize: 11, fill: COLORS.slate }} axisLine={false} tickLine={false} minTickGap={24} />
          <YAxis tickFormatter={peso} tick={{ fontSize: 11, fill: COLORS.slate }} axisLine={false} tickLine={false} width={72} />
          <Tooltip formatter={(v) => peso(Number(v))} labelFormatter={(l) => shortDate(String(l))} contentStyle={tooltipStyle} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          {series.map((s) => (
            <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={COLORS[s.color]} strokeWidth={2} fill={`url(#g-${s.key})`} />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CountBarChart({ data, series }: { data: Record<string, number | string>[]; series: { key: string; label: string; color: keyof typeof COLORS }[] }) {
  if (!data.length) return <EmptyChart />;
  return (
    <div className="h-64 w-full" role="img" aria-label={`Chart of ${series.map((s) => s.label).join(" and ")}`}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid stroke="#EEF2F7" vertical={false} />
          <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fontSize: 11, fill: COLORS.slate }} axisLine={false} tickLine={false} minTickGap={24} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: COLORS.slate }} axisLine={false} tickLine={false} />
          <Tooltip labelFormatter={(l) => shortDate(String(l))} contentStyle={tooltipStyle} cursor={{ fill: "#EFF6FC" }} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          {series.map((s) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={COLORS[s.color]} radius={[6, 6, 0, 0]} maxBarSize={28} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function HorizontalMoneyBars({ data }: { data: { label: string; value: number }[] }) {
  if (!data.length || data.every((d) => d.value === 0)) return <EmptyChart />;
  return (
    <div className="w-full" style={{ height: Math.max(160, data.length * 44) }} role="img" aria-label="Bar chart">
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }}>
          <CartesianGrid stroke="#EEF2F7" horizontal={false} />
          <XAxis type="number" tickFormatter={peso} tick={{ fontSize: 11, fill: COLORS.slate }} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="label" width={130} tick={{ fontSize: 12, fill: COLORS.navy }} axisLine={false} tickLine={false} />
          <Tooltip formatter={(v) => peso(Number(v))} contentStyle={tooltipStyle} cursor={{ fill: "#EFF6FC" }} />
          <Bar dataKey="value" name="Amount" fill={COLORS.royal} radius={[0, 6, 6, 0]} maxBarSize={24} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const PIE = [COLORS.royal, COLORS.gold, COLORS.sky, COLORS.navy, COLORS.slate];
export function DonutChart({ data }: { data: { label: string; value: number }[] }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  if (!total) return <EmptyChart />;
  return (
    <div className="h-56 w-full" role="img" aria-label="Donut chart">
      <ResponsiveContainer>
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="label" innerRadius="58%" outerRadius="85%" paddingAngle={2} stroke="none">
            {data.map((_, i) => (
              <Cell key={i} fill={PIE[i % PIE.length]} />
            ))}
          </Pie>
          <Tooltip formatter={(v) => peso(Number(v))} contentStyle={tooltipStyle} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

function EmptyChart() {
  return <div className="grid h-48 place-items-center rounded-xl bg-mist text-sm text-slate">No data for this period yet.</div>;
}

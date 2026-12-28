// The charts, in a file of their own: the drawing library is fetched only when a screen shows one.
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ParPoint, ScoreRow, Summary } from "@/lib/workspace";
import { chartStyle, money } from "./ui";

const axisMoney = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}m` : v >= 1e3 ? `${Math.round(v / 1e3)}k` : String(v));

export function FlowChart({ data }: { data: Summary["monthly_flow"] }) {
  return <ResponsiveContainer width="100%" height="100%"><BarChart data={data}><CartesianGrid vertical={false} stroke={chartStyle.grid} /><XAxis dataKey="month" tickLine={false} axisLine={false} tick={chartStyle.tick} /><YAxis tickFormatter={axisMoney} tickLine={false} axisLine={false} width={48} tick={chartStyle.tick} /><Tooltip formatter={(v: number) => money(v)} contentStyle={chartStyle.tooltip} cursor={chartStyle.cursor} /><Legend /><Bar dataKey="disbursed" name="Lent" fill="hsl(var(--chart-2))" radius={[6, 6, 0, 0]} isAnimationActive={false} /><Bar dataKey="collected" name="Collected" fill="hsl(var(--chart-1))" radius={[6, 6, 0, 0]} isAnimationActive={false} /></BarChart></ResponsiveContainer>;
}
export function ParChart({ data }: { data: ParPoint[] }) {
  const top = Math.max(5, ...data.map((p) => p.par30 ?? 0));
  return (
    <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 16, right: 16, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={chartStyle.grid} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={chartStyle.tick} minTickGap={24} />
              <YAxis tickFormatter={(v: number) => `${v}%`} tickLine={false} axisLine={false} width={44} tick={chartStyle.tick} domain={[0, Math.ceil(top / 5) * 5]} />
              <Tooltip formatter={(v: number) => `${v}%`} contentStyle={chartStyle.tooltip} />
              <Legend />
              <Line type="monotone" dataKey="par30" name="Over 30 days" stroke="hsl(var(--chart-3))" strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
              <Line type="monotone" dataKey="par60" name="Over 60 days" stroke="hsl(var(--chart-4))" strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
              <Line type="monotone" dataKey="par90" name="Over 90 days" stroke="hsl(var(--chart-2))" strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
  );
}
export function ScoreChart({ rows }: { rows: ScoreRow[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows.map((r) => ({ ...r, short: r.name.split(" ")[0] ?? r.name }))} margin={{ top: 16, right: 16, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke={chartStyle.grid} />
                  <XAxis dataKey="short" tickLine={false} axisLine={false} tick={chartStyle.tick} />
                  <YAxis tickFormatter={axisMoney} tickLine={false} axisLine={false} width={48} tick={chartStyle.tick} />
                  <Tooltip formatter={(v: number) => money(v)} labelFormatter={(_, items) => (items[0]?.payload as { name?: string } | undefined)?.name ?? ""} contentStyle={chartStyle.tooltip} cursor={chartStyle.cursor} />
                  <Legend />
                  <Bar dataKey="book_amount" name="Book size" fill="hsl(var(--chart-2))" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                  <Bar dataKey="collected" name="Collected" fill="hsl(var(--chart-1))" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
  );
}

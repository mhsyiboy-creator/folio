import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { chartFill } from "@/components/folio/chart-colors";
import { formatRial, type CategoryTotal } from "@/lib/budget/model";

export function SpendPie({ rows }: { rows: CategoryTotal[] }) {
  const reduce =
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const data = rows.map((row, index) => ({ ...row, fill: chartFill(index) }));

  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie
          data={data}
          dataKey="rials"
          nameKey="label"
          innerRadius="64%"
          outerRadius="90%"
          paddingAngle={2}
          stroke="var(--color-surface)"
          strokeWidth={2}
          isAnimationActive={!reduce}
        >
          {data.map((row) => (
            <Cell key={row.id} fill={row.fill} />
          ))}
        </Pie>
        <Tooltip
          content={({ active, payload }) => {
            const item = payload?.[0];
            if (!active || !item) return null;
            const rials = typeof item.value === "number" ? item.value : 0;
            return (
              <div className="rounded-md border border-line bg-raised px-3 py-2 text-sm shadow-panel">
                <p className="text-faint">{item.name}</p>
                <p className="font-medium tabular-nums">{formatRial(rials)}</p>
              </div>
            );
          }}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}

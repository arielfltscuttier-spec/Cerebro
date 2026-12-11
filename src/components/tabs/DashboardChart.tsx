import React, { useMemo } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { format } from 'date-fns';
import type { NetWorthSnapshot } from '../../types';
import { formatGs } from '../../lib/format';

interface DashboardChartProps {
  snapshots: NetWorthSnapshot[];
  currentNetWorth: number;
}

const MONTH_LABELS = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
] as const;

function formatMonthLabel(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const monthIdx = Number(monthStr) - 1;
  if (monthIdx >= 0 && monthIdx < 12 && yearStr) {
    return `${MONTH_LABELS[monthIdx]} ${yearStr.slice(-2)}`;
  }
  return monthKey;
}

const DashboardChart: React.FC<DashboardChartProps> = ({ snapshots, currentNetWorth }) => {
  const chartData = useMemo(() => {
    const currentMonthKey = format(new Date(), 'yyyy-MM');
    const byMonth = new Map<string, number>();

    for (const snap of snapshots) {
      if (snap.month && typeof snap.netWorth === 'number' && Number.isFinite(snap.netWorth)) {
        byMonth.set(snap.month, snap.netWorth);
      }
    }

    // Reflect live net worth for the current month if not saved yet, or keep live accuracy
    byMonth.set(currentMonthKey, Math.round(currentNetWorth));

    return Array.from(byMonth.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-12)
      .map(([month, netWorth]) => ({
        month,
        name: formatMonthLabel(month),
        val: netWorth,
      }));
  }, [snapshots, currentNetWorth]);

  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={chartData} margin={{ top: 12, right: 16, left: 4, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(255,255,255,0.05)" />
        <XAxis
          dataKey="name"
          axisLine={false}
          tickLine={false}
          tick={{ fill: '#64748b', fontSize: 10, fontWeight: 'bold' }}
        />
        <YAxis
          axisLine={false}
          tickLine={false}
          width={52}
          tick={{ fill: '#64748b', fontSize: 10 }}
          tickFormatter={(value: number) => {
            const abs = Math.abs(value);
            const sign = value < 0 ? '-' : '';
            if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1)}B`;
            if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
            if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}k`;
            return String(value);
          }}
        />
        <Tooltip
          contentStyle={{
            borderRadius: '16px',
            backgroundColor: '#0f172a',
            border: '1px solid rgba(255,255,255,0.1)',
            backdropFilter: 'blur(10px)',
            boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.5)',
            color: '#fff',
          }}
          itemStyle={{ color: '#818cf8', fontWeight: 'bold', fontSize: '12px' }}
          formatter={(value) => [formatGs(Number(value ?? 0)), 'PATRIMONIO NETO']}
        />
        <Line
          type="monotone"
          dataKey="val"
          stroke="#6366f1"
          strokeWidth={3}
          dot={{ r: 4, fill: '#818cf8', stroke: '#0f172a', strokeWidth: 2 }}
          activeDot={{ r: 6, fill: '#a5b4fc', stroke: '#4f46e5', strokeWidth: 2 }}
          animationDuration={1200}
        />
      </LineChart>
    </ResponsiveContainer>
  );
};

export default DashboardChart;

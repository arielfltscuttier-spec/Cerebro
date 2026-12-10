import React from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatGs } from '../../lib/format';

interface DashboardChartProps {
  totalPatrimonio: number;
}

const DashboardChart: React.FC<DashboardChartProps> = ({ totalPatrimonio }) => (
  <ResponsiveContainer width="100%" height="100%">
    <AreaChart
      data={[
        { name: 'Ene', val: 25000000 },
        { name: 'Feb', val: 28000000 },
        { name: 'Mar', val: 31000000 },
        { name: 'Abr', val: totalPatrimonio },
      ]}
    >
      <defs>
        <linearGradient id="colorVal" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#818cf8" stopOpacity={0.2} />
          <stop offset="100%" stopColor="#4f46e5" stopOpacity={0} />
        </linearGradient>
      </defs>
      <CartesianGrid strokeDasharray="0" vertical={false} stroke="rgba(255,255,255,0.03)" />
      <XAxis
        dataKey="name"
        axisLine={false}
        tickLine={false}
        tick={{ fill: '#475569', fontSize: 10, fontWeight: 'bold' }}
      />
      <YAxis hide />
      <Tooltip
        contentStyle={{
          borderRadius: '16px',
          backgroundColor: '#0f172a',
          border: '1px solid rgba(255,255,255,0.1)',
          backdropFilter: 'blur(10px)',
          boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.5)',
        }}
        itemStyle={{ color: '#818cf8', fontWeight: 'bold', fontSize: '12px' }}
        formatter={(value: number) => [formatGs(value), 'PATRIMONIO']}
      />
      <Area
        type="monotone"
        dataKey="val"
        stroke="#6366f1"
        strokeWidth={4}
        fillOpacity={1}
        fill="url(#colorVal)"
        className="glow-line"
        animationDuration={2000}
      />
    </AreaChart>
  </ResponsiveContainer>
);

export default DashboardChart;

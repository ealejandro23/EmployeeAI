'use client';

import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line, PieChart, Pie, Cell } from 'recharts';
import { TrendingUp, TrendingDown, MessageSquare, Clock, Users, Zap } from 'lucide-react';

interface AnalyticsData {
  conversationsOverTime: { date: string; count: number }[];
  channelDistribution: { channel: string; count: number }[];
  responseTimes: { hour: string; avgTime: number }[];
  resolutionRate: number;
  totalConversations: number;
  avgResponseTime: number;
  aiResolutionRate: number;
  totalCustomers: number;
}

const COLORS = ['#3b82f6', '#22c55e', '#a855f7', '#f97316', '#ef4444'];

export default function AnalyticsPage() {
  const [period, setPeriod] = useState('30d');

  const { data: analytics, isLoading } = useQuery({
    queryKey: ['analytics', period],
    queryFn: async () => {
      const { data } = await api.get('/api/v1/analytics', { params: { period } });
      return (data?.data || data) as AnalyticsData;
    },
  });

  const stats = [
    { label: 'Total conversaciones', value: analytics?.totalConversations || 0, icon: MessageSquare, color: 'bg-blue-500', change: '+18%' },
    { label: 'Tiempo de respuesta', value: `${analytics?.avgResponseTime || 0}s`, icon: Clock, color: 'bg-green-500', change: '-12%' },
    { label: 'Resolucion IA', value: `${analytics?.aiResolutionRate || 0}%`, icon: Zap, color: 'bg-purple-500', change: '+5%' },
    { label: 'Clientes activos', value: analytics?.totalCustomers || 0, icon: Users, color: 'bg-orange-500', change: '+8%' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Analiticas</h1>
          <p className="text-gray-500">Metricas y tendencias de tu plataforma</p>
        </div>
        <select
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800"
        >
          <option value="7d">Ultimos 7 dias</option>
          <option value="30d">Ultimos 30 dias</option>
          <option value="90d">Ultimos 90 dias</option>
        </select>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-gray-900">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">{stat.label}</p>
                <p className="mt-1 text-2xl font-bold">{stat.value}</p>
                <div className="mt-1 flex items-center gap-1 text-sm">
                  {stat.change.startsWith('+') ? (
                    <TrendingUp className="h-3 w-3 text-green-600" />
                  ) : (
                    <TrendingDown className="h-3 w-3 text-red-600" />
                  )}
                  <span className={stat.change.startsWith('+') ? 'text-green-600' : 'text-red-600'}>{stat.change}</span>
                </div>
              </div>
              <div className={`rounded-lg p-3 ${stat.color}`}>
                <stat.icon className="h-6 w-6 text-white" />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-gray-900">
          <h3 className="mb-4 text-lg font-semibold">Conversaciones por dia</h3>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={analytics?.conversationsOverTime || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="date" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="count" fill="#3b82f6" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-gray-900">
          <h3 className="mb-4 text-lg font-semibold">Distribucion por canal</h3>
          <ResponsiveContainer width="100%" height={300}>
            <PieChart>
              <Pie
                data={analytics?.channelDistribution || []}
                cx="50%"
                cy="50%"
                outerRadius={100}
                dataKey="count"
                nameKey="channel"
                label={({ channel, percent }) => `${channel} (${(percent * 100).toFixed(0)}%)`}
              >
                {(analytics?.channelDistribution || []).map((_, index) => (
                  <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-gray-900 lg:col-span-2">
          <h3 className="mb-4 text-lg font-semibold">Tiempos de respuesta (segundos)</h3>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={analytics?.responseTimes || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="hour" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Line type="monotone" dataKey="avgTime" stroke="#3b82f6" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

'use client';

import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { DashboardLayout } from '@/components/layout/dashboard-layout';
import { MessageSquare, Users, Calendar, TrendingUp } from 'lucide-react';

function MetricCard({ title, value, change, icon: Icon, color }: any) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-gray-900">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-gray-500">{title}</p>
          <p className="mt-1 text-2xl font-bold">{value}</p>
          {change && (
            <p className="mt-1 text-sm text-green-600">{change}</p>
          )}
        </div>
        <div className={`rounded-lg p-3 ${color}`}>
          <Icon className="h-6 w-6 text-white" />
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { data: stats } = useQuery({
    queryKey: ['dashboard-stats'],
    queryFn: async () => {
      const { data } = await api.get('/api/v1/analytics/dashboard');
      return data?.data;
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <p className="text-gray-500">Vista general de tu plataforma</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          title="Conversaciones activas"
          value={stats?.activeConversations || 0}
          change="+12% esta semana"
          icon={MessageSquare}
          color="bg-blue-500"
        />
        <MetricCard
          title="Clientes totales"
          value={stats?.totalCustomers || 0}
          change="+5% este mes"
          icon={Users}
          color="bg-green-500"
        />
        <MetricCard
          title="Citas programadas"
          value={stats?.upcomingAppointments || 0}
          icon={Calendar}
          color="bg-purple-500"
        />
        <MetricCard
          title="Tasa de resolucion"
          value={`${stats?.resolutionRate || 0}%`}
          change="+3% este mes"
          icon={TrendingUp}
          color="bg-orange-500"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <h3 className="text-lg font-semibold">Conversaciones recientes</h3>
          <p className="text-gray-500 text-sm">Ultimas interacciones con clientes</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <h3 className="text-lg font-semibold">Rendimiento del agente</h3>
          <p className="text-gray-500 text-sm">Metricas de atencion automatizada</p>
        </div>
      </div>
    </div>
  );
}

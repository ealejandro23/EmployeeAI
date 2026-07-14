'use client';

import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Search, Plus, Phone, Mail, Building2, Tag } from 'lucide-react';
import { useState } from 'react';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';

interface Customer {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  company: string;
  tags: string[];
  stage: string;
  createdAt: string;
}

const stages = ['lead', 'prospect', 'qualified', 'proposal', 'negotiation', 'won', 'lost'];
const stageColors: Record<string, string> = {
  lead: 'bg-gray-100 text-gray-700',
  prospect: 'bg-blue-100 text-blue-700',
  qualified: 'bg-indigo-100 text-indigo-700',
  proposal: 'bg-purple-100 text-purple-700',
  negotiation: 'bg-yellow-100 text-yellow-700',
  won: 'bg-green-100 text-green-700',
  lost: 'bg-red-100 text-red-700',
};

export default function CRMPage() {
  const [search, setSearch] = useState('');
  const [view, setView] = useState<'list' | 'pipeline'>('list');
  const [selectedStage, setSelectedStage] = useState<string>('all');

  const { data: customers } = useQuery({
    queryKey: ['customers'],
    queryFn: async () => {
      const { data } = await api.get('/api/v1/crm/customers');
      return (data?.data || data || []) as Customer[];
    },
  });

  const filteredCustomers = (customers || []).filter((c) => {
    const matchesSearch = `${c.firstName} ${c.lastName} ${c.email} ${c.company}`
      .toLowerCase()
      .includes(search.toLowerCase());
    const matchesStage = selectedStage === 'all' || c.stage === selectedStage;
    return matchesSearch && matchesStage;
  });

  const customersByStage = stages.reduce((acc, stage) => {
    acc[stage] = filteredCustomers.filter((c) => c.stage === stage);
    return acc;
  }, {} as Record<string, Customer[]>);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">CRM - Clientes</h1>
          <p className="text-gray-500">Gestiona tu cartera de clientes</p>
        </div>
        <Button>
          <Plus className="mr-2 h-4 w-4" />
          Nuevo Cliente
        </Button>
      </div>

      <div className="flex items-center gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Buscar por nombre, email o empresa..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-10 pr-4 text-sm focus:border-brand-500 focus:outline-none dark:border-gray-700 dark:bg-gray-800"
          />
        </div>
        <select
          value={selectedStage}
          onChange={(e) => setSelectedStage(e.target.value)}
          className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none dark:border-gray-700 dark:bg-gray-800"
        >
          <option value="all">Todos los etapas</option>
          {stages.map((s) => (
            <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
          ))}
        </select>
        <div className="flex rounded-lg border border-gray-200 dark:border-gray-700">
          <button
            onClick={() => setView('list')}
            className={`px-3 py-2 text-sm ${view === 'list' ? 'bg-brand-50 text-brand-700' : 'text-gray-500'}`}
          >
            Lista
          </button>
          <button
            onClick={() => setView('pipeline')}
            className={`px-3 py-2 text-sm ${view === 'pipeline' ? 'bg-brand-50 text-brand-700' : 'text-gray-500'}`}
          >
            Pipeline
          </button>
        </div>
      </div>

      {view === 'list' ? (
        <div className="rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-200 dark:border-gray-800">
                <th className="px-6 py-3 text-left text-xs font-medium uppercase text-gray-500">Cliente</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase text-gray-500">Contacto</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase text-gray-500">Empresa</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase text-gray-500">Etapa</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase text-gray-500">Tags</th>
                <th className="px-6 py-3 text-left text-xs font-medium uppercase text-gray-500">Creado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {filteredCustomers.map((customer) => (
                <tr key={customer.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-100 text-brand-700">
                        {customer.firstName[0]}{customer.lastName[0]}
                      </div>
                      <div>
                        <p className="font-medium">{customer.firstName} {customer.lastName}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="space-y-1">
                      {customer.email && (
                        <div className="flex items-center gap-1 text-sm text-gray-500">
                          <Mail className="h-3 w-3" /> {customer.email}
                        </div>
                      )}
                      {customer.phone && (
                        <div className="flex items-center gap-1 text-sm text-gray-500">
                          <Phone className="h-3 w-3" /> {customer.phone}
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-1 text-sm text-gray-500">
                      <Building2 className="h-3 w-3" /> {customer.company || '-'}
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${stageColors[customer.stage] || ''}`}>
                      {customer.stage}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex gap-1">
                      {customer.tags?.slice(0, 3).map((tag) => (
                        <span key={tag} className="inline-flex items-center gap-1 rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-600 dark:bg-gray-800">
                          <Tag className="h-2 w-2" /> {tag}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-500">
                    {format(new Date(customer.createdAt), 'dd MMM yyyy', { locale: es })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {stages.map((stage) => (
            <div key={stage} className="min-w-[280px] flex-1">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-medium capitalize text-gray-700 dark:text-gray-300">{stage}</h3>
                <span className="text-xs text-gray-500">{customersByStage[stage]?.length || 0}</span>
              </div>
              <div className="space-y-2">
                {customersByStage[stage]?.map((customer) => (
                  <div key={customer.id} className="rounded-lg border border-gray-200 bg-white p-3 shadow-sm dark:border-gray-700 dark:bg-gray-900">
                    <p className="font-medium">{customer.firstName} {customer.lastName}</p>
                    <p className="text-xs text-gray-500">{customer.company || customer.email}</p>
                    {customer.tags?.length > 0 && (
                      <div className="mt-2 flex gap-1">
                        {customer.tags.slice(0, 2).map((tag) => (
                          <span key={tag} className="rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600">{tag}</span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

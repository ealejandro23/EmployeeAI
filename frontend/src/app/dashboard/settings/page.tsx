'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { useAuthStore } from '@/stores/auth.store';
import { Button } from '@/components/ui/button';
import { Save, Bot, Building2, Bell, Puzzle, Key } from 'lucide-react';
import { useState } from 'react';

interface TenantSettings {
  name: string;
  plan: string;
  aiConfig: {
    greeting: string;
    fallbackMessage: string;
    language: string;
    autoAssign: boolean;
    maxConcurrentChats: number;
  };
  integrations: {
    whatsapp: { enabled: boolean; apiKey: string };
    telegram: { enabled: boolean; botToken: string };
    webchat: { enabled: boolean };
    email: { enabled: boolean; smtpHost: string };
  };
}

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const [activeTab, setActiveTab] = useState('ai');

  const { data: settings, isLoading } = useQuery({
    queryKey: ['tenant-settings'],
    queryFn: async () => {
      const { data } = await api.get('/api/v1/settings');
      return (data?.data || data) as TenantSettings;
    },
  });

  const [aiConfig, setAiConfig] = useState({
    greeting: settings?.aiConfig?.greeting || '',
    fallbackMessage: settings?.aiConfig?.fallbackMessage || '',
    language: settings?.aiConfig?.language || 'es',
    autoAssign: settings?.aiConfig?.autoAssign ?? true,
    maxConcurrentChats: settings?.aiConfig?.maxConcurrentChats || 10,
  });

  const saveMutation = useMutation({
    mutationFn: async (newSettings: Partial<TenantSettings>) => {
      const { data } = await api.put('/api/v1/settings', newSettings);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenant-settings'] });
    },
  });

  const tabs = [
    { id: 'ai', label: 'Agente IA', icon: Bot },
    { id: 'company', label: 'Empresa', icon: Building2 },
    { id: 'notifications', label: 'Notificaciones', icon: Bell },
    { id: 'integrations', label: 'Integraciones', icon: Puzzle },
    { id: 'api', label: 'API Keys', icon: Key },
  ];

  const handleSaveAiConfig = () => {
    saveMutation.mutate({ aiConfig });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Configuracion</h1>
        <p className="text-gray-500">Administra la configuracion de tu cuenta y plataforma</p>
      </div>

      <div className="flex gap-6">
        <div className="w-56">
          <nav className="space-y-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  activeTab === tab.id
                    ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-400'
                    : 'text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800'
                }`}
              >
                <tab.icon className="h-4 w-4" />
                {tab.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="flex-1 rounded-xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-gray-900">
          {activeTab === 'ai' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold">Configuracion del Agente IA</h2>
                <p className="text-sm text-gray-500">Personaliza el comportamiento de tu asistente virtual</p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium">Mensaje de saludo</label>
                  <textarea
                    value={aiConfig.greeting}
                    onChange={(e) => setAiConfig({ ...aiConfig, greeting: e.target.value })}
                    rows={2}
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none dark:border-gray-700 dark:bg-gray-800"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium">Mensaje de respaldo</label>
                  <textarea
                    value={aiConfig.fallbackMessage}
                    onChange={(e) => setAiConfig({ ...aiConfig, fallbackMessage: e.target.value })}
                    rows={2}
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none dark:border-gray-700 dark:bg-gray-800"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium">Idioma</label>
                    <select
                      value={aiConfig.language}
                      onChange={(e) => setAiConfig({ ...aiConfig, language: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none dark:border-gray-700 dark:bg-gray-800"
                    >
                      <option value="es">Espanol</option>
                      <option value="en">English</option>
                      <option value="pt">Portugues</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium">Chats simultaneos maximos</label>
                    <input
                      type="number"
                      value={aiConfig.maxConcurrentChats}
                      onChange={(e) => setAiConfig({ ...aiConfig, maxConcurrentChats: parseInt(e.target.value) })}
                      className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none dark:border-gray-700 dark:bg-gray-800"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    id="autoAssign"
                    checked={aiConfig.autoAssign}
                    onChange={(e) => setAiConfig({ ...aiConfig, autoAssign: e.target.checked })}
                    className="h-4 w-4 rounded border-gray-300 text-brand-600"
                  />
                  <label htmlFor="autoAssign" className="text-sm font-medium">
                    Asignar automaticamente conversaciones a agentes humanos cuando el IA no pueda resolver
                  </label>
                </div>
              </div>

              <div className="flex justify-end">
                <Button onClick={handleSaveAiConfig} disabled={saveMutation.isPending}>
                  <Save className="mr-2 h-4 w-4" />
                  {saveMutation.isPending ? 'Guardando...' : 'Guardar cambios'}
                </Button>
              </div>
            </div>
          )}

          {activeTab === 'company' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold">Informacion de la Empresa</h2>
                <p className="text-sm text-gray-500">Datos generales de tu organizacion</p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium">Nombre</label>
                  <input
                    type="text"
                    defaultValue={settings?.name || ''}
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none dark:border-gray-700 dark:bg-gray-800"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium">Plan actual</label>
                  <input
                    type="text"
                    defaultValue={settings?.plan || ''}
                    disabled
                    className="mt-1 w-full rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-sm dark:border-gray-700 dark:bg-gray-800"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <Button onClick={() => saveMutation.mutate({ name: settings?.name })}>
                  <Save className="mr-2 h-4 w-4" /> Guardar
                </Button>
              </div>
            </div>
          )}

          {activeTab === 'integrations' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold">Integraciones</h2>
                <p className="text-sm text-gray-500">Conecta tus canales de comunicacion</p>
              </div>
              {[
                { name: 'WhatsApp Business', key: 'whatsapp', description: 'Envia y recibe mensajes por WhatsApp' },
                { name: 'Telegram', key: 'telegram', description: 'Bot de Telegram para atencion al cliente' },
                { name: 'Webchat', key: 'webchat', description: 'Widget de chat para tu sitio web' },
                { name: 'Email', key: 'email', description: 'Respuestas automaticas por correo' },
              ].map((integration) => (
                <div key={integration.key} className="flex items-center justify-between rounded-lg border border-gray-200 p-4 dark:border-gray-700">
                  <div>
                    <p className="font-medium">{integration.name}</p>
                    <p className="text-sm text-gray-500">{integration.description}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`text-sm font-medium ${
                      settings?.integrations?.[integration.key as keyof typeof settings.integrations]?.enabled
                        ? 'text-green-600' : 'text-gray-400'
                    }`}>
                      {settings?.integrations?.[integration.key as keyof typeof settings.integrations]?.enabled ? 'Conectado' : 'Desconectado'}
                    </span>
                    <Button variant="secondary" size="sm">
                      {settings?.integrations?.[integration.key as keyof typeof settings.integrations]?.enabled ? 'Configurar' : 'Conectar'}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'notifications' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold">Notificaciones</h2>
                <p className="text-sm text-gray-500">Configura tus preferencias de notificacion</p>
              </div>
              {[
                { label: 'Nuevas conversaciones', description: 'Recibe una alerta cuando un nuevo cliente inicie una conversacion' },
                { label: 'Mensajes pendientes', description: 'Notificacion cuando hay mensajes sin responder por mas de 5 minutos' },
                { label: 'Citas del dia', description: 'Recordatorio de citas programadas para el dia' },
                { label: 'Reportes semanales', description: 'Resumen semanal de metricas y actividad' },
              ].map((item, i) => (
                <div key={i} className="flex items-center justify-between rounded-lg border border-gray-200 p-4 dark:border-gray-700">
                  <div>
                    <p className="font-medium">{item.label}</p>
                    <p className="text-sm text-gray-500">{item.description}</p>
                  </div>
                  <input
                    type="checkbox"
                    defaultChecked
                    className="h-4 w-4 rounded border-gray-300 text-brand-600"
                  />
                </div>
              ))}
            </div>
          )}

          {activeTab === 'api' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold">API Keys</h2>
                <p className="text-sm text-gray-500">Gestiona las llaves de acceso a la API</p>
              </div>
              <div className="rounded-lg border border-gray-200 p-4 dark:border-gray-700">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium">API Key (Produccion)</p>
                    <p className="font-mono text-sm text-gray-500">ae_prod_****************************</p>
                  </div>
                  <Button variant="secondary" size="sm">Regenerar</Button>
                </div>
              </div>
              <div className="rounded-lg border border-gray-200 p-4 dark:border-gray-700">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium">API Key (Pruebas)</p>
                    <p className="font-mono text-sm text-gray-500">ae_test_****************************</p>
                  </div>
                  <Button variant="secondary" size="sm">Regenerar</Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

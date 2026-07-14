'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { clsx } from 'clsx';
import {
  LayoutDashboard, MessageSquare, Users, Calendar, FileText,
  BookOpen, BarChart3, Settings, Bell, CreditCard, Bot,
} from 'lucide-react';

const navigation = [
  { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { name: 'Conversaciones', href: '/dashboard/conversations', icon: MessageSquare },
  { name: 'Agentes IA', href: '/dashboard/agents', icon: Bot },
  { name: 'Clientes', href: '/dashboard/crm', icon: Users },
  { name: 'Calendario', href: '/dashboard/calendar', icon: Calendar },
  { name: 'Cotizaciones', href: '/dashboard/quotes', icon: FileText },
  { name: 'Conocimiento', href: '/dashboard/knowledge', icon: BookOpen },
  { name: 'Analiticas', href: '/dashboard/analytics', icon: BarChart3 },
  { name: 'Facturacion', href: '/dashboard/billing', icon: CreditCard },
  { name: 'Notificaciones', href: '/dashboard/notifications', icon: Bell },
  { name: 'Configuracion', href: '/dashboard/settings', icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <div className="flex h-full w-64 flex-col bg-white dark:bg-gray-900 border-r border-gray-200 dark:border-gray-800">
      <div className="flex h-16 items-center gap-2 px-6 border-b border-gray-200 dark:border-gray-800">
        <div className="h-8 w-8 rounded-lg bg-brand-600 flex items-center justify-center">
          <span className="text-white font-bold text-sm">AI</span>
        </div>
        <span className="font-bold text-lg">AI Employee</span>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4">
        <div className="space-y-1">
          {navigation.map((item) => {
            const isActive = pathname === item.href || pathname?.startsWith(item.href + '/');
            return (
              <Link
                key={item.name}
                href={item.href}
                className={clsx(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-400'
                    : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800',
                )}
              >
                <item.icon className="h-5 w-5" />
                {item.name}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

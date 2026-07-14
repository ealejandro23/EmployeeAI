'use client';

import { useQuery } from '@tanstack/react-query';
import api from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Plus, ChevronLeft, ChevronRight, Clock, MapPin, User } from 'lucide-react';
import { useState, useMemo } from 'react';
import {
  format, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay,
  addMonths, subMonths, isToday, startOfWeek, endOfWeek, isSameMonth,
} from 'date-fns';
import { es } from 'date-fns/locale';

interface Appointment {
  id: string;
  title: string;
  description: string;
  startTime: string;
  endTime: string;
  status: 'scheduled' | 'confirmed' | 'completed' | 'cancelled';
  customer: { firstName: string; lastName: string };
  assignedTo: { firstName: string; lastName: string };
  location?: string;
}

const statusColors: Record<string, string> = {
  scheduled: 'bg-blue-100 text-blue-700',
  confirmed: 'bg-green-100 text-green-700',
  completed: 'bg-gray-100 text-gray-600',
  cancelled: 'bg-red-100 text-red-700',
};

export default function CalendarPage() {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(new Date());

  const { data: appointments } = useQuery({
    queryKey: ['appointments', format(currentDate, 'yyyy-MM')],
    queryFn: async () => {
      const { data } = await api.get('/api/v1/appointments', {
        params: { month: format(currentDate, 'yyyy-MM') },
      });
      return (data?.data || data || []) as Appointment[];
    },
  });

  const calendarDays = useMemo(() => {
    const monthStart = startOfMonth(currentDate);
    const monthEnd = endOfMonth(currentDate);
    const calStart = startOfWeek(monthStart, { weekStartsOn: 1 });
    const calEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });
    return eachDayOfInterval({ start: calStart, end: calEnd });
  }, [currentDate]);

  const getAppointmentsForDay = (day: Date) => {
    return (appointments || []).filter((apt) => isSameDay(new Date(apt.startTime), day));
  };

  const selectedDayAppointments = selectedDate ? getAppointmentsForDay(selectedDate) : [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Calendario</h1>
          <p className="text-gray-500">Gestiona tus citas y reuniones</p>
        </div>
        <Button>
          <Plus className="mr-2 h-4 w-4" />
          Nueva Cita
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-gray-900">
          <div className="flex items-center justify-between mb-6">
            <button onClick={() => setCurrentDate(subMonths(currentDate, 1))} className="rounded-lg p-2 hover:bg-gray-100 dark:hover:bg-gray-800">
              <ChevronLeft className="h-5 w-5" />
            </button>
            <h2 className="text-lg font-semibold capitalize">{format(currentDate, 'MMMM yyyy', { locale: es })}</h2>
            <button onClick={() => setCurrentDate(addMonths(currentDate, 1))} className="rounded-lg p-2 hover:bg-gray-100 dark:hover:bg-gray-800">
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1">
            {['Lun', 'Mar', 'Mie', 'Jue', 'Vie', 'Sab', 'Dom'].map((day) => (
              <div key={day} className="py-2 text-center text-xs font-medium text-gray-500">{day}</div>
            ))}
            {calendarDays.map((day) => {
              const dayAppointments = getAppointmentsForDay(day);
              const isSelected = selectedDate && isSameDay(day, selectedDate);
              const isCurrentMonth = isSameMonth(day, currentDate);

              return (
                <button
                  key={day.toISOString()}
                  onClick={() => setSelectedDate(day)}
                  className={`relative flex h-20 flex-col rounded-lg border p-1 text-left transition-colors ${
                    isSelected ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/20' : 'border-transparent hover:bg-gray-50 dark:hover:bg-gray-800'
                  } ${!isCurrentMonth ? 'opacity-40' : ''} ${isToday(day) ? 'font-bold' : ''}`}
                >
                  <span className={`text-sm ${isToday(day) ? 'flex h-6 w-6 items-center justify-center rounded-full bg-brand-600 text-white' : ''}`}>
                    {format(day, 'd')}
                  </span>
                  <div className="mt-auto space-y-0.5">
                    {dayAppointments.slice(0, 2).map((apt) => (
                      <div key={apt.id} className="truncate rounded bg-brand-100 px-1 py-0.5 text-xs text-brand-700">
                        {apt.title}
                      </div>
                    ))}
                    {dayAppointments.length > 2 && (
                      <div className="text-xs text-gray-500">+{dayAppointments.length - 2} mas</div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-6 dark:border-gray-800 dark:bg-gray-900">
          <h3 className="text-lg font-semibold mb-4">
            {selectedDate ? format(selectedDate, 'EEEE d', { locale: es }) : 'Selecciona un dia'}
          </h3>

          <div className="space-y-3">
            {selectedDayAppointments.length === 0 ? (
              <p className="text-sm text-gray-500">No hay citas programadas</p>
            ) : (
              selectedDayAppointments.map((apt) => (
                <div key={apt.id} className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                  <div className="flex items-center justify-between">
                    <p className="font-medium text-sm">{apt.title}</p>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusColors[apt.status]}`}>
                      {apt.status}
                    </span>
                  </div>
                  <div className="mt-2 space-y-1">
                    <div className="flex items-center gap-1 text-xs text-gray-500">
                      <Clock className="h-3 w-3" />
                      {format(new Date(apt.startTime), 'HH:mm')} - {format(new Date(apt.endTime), 'HH:mm')}
                    </div>
                    <div className="flex items-center gap-1 text-xs text-gray-500">
                      <User className="h-3 w-3" />
                      {apt.customer.firstName} {apt.customer.lastName}
                    </div>
                    {apt.location && (
                      <div className="flex items-center gap-1 text-xs text-gray-500">
                        <MapPin className="h-3 w-3" /> {apt.location}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

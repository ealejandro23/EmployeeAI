import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { AppointmentStatus } from '@prisma/client';
import { GoogleCalendarService } from './integrations/google-calendar.service';
import { OutlookService } from './integrations/outlook.service';

@Injectable()
export class CalendarService {
  private readonly logger = new Logger(CalendarService.name);

  constructor(
    private prisma: PrismaService,
    private googleCalendar: GoogleCalendarService,
    private outlookService: OutlookService,
  ) {}

  async getAvailableSlots(tenantId: string, date: string, duration: number, agentId?: string) {
    const dayStart = new Date(date);
    dayStart.setHours(9, 0, 0, 0);

    const dayEnd = new Date(date);
    dayEnd.setHours(18, 0, 0, 0);

    const existingAppointments = await this.prisma.appointment.findMany({
      where: {
        tenantId,
        status: { not: AppointmentStatus.CANCELLED },
        startTime: { gte: dayStart },
        endTime: { lte: dayEnd },
        ...(agentId ? { agentId } : {}),
      },
      orderBy: { startTime: 'asc' },
    });

    const slots: { start: Date; end: Date }[] = [];
    let current = new Date(dayStart);

    while (current.getTime() + duration * 60000 <= dayEnd.getTime()) {
      const slotEnd = new Date(current.getTime() + duration * 60000);

      const isOccupied = existingAppointments.some((apt) => {
        const aptStart = new Date(apt.startTime);
        const aptEnd = new Date(apt.endTime);
        return current < aptEnd && slotEnd > aptStart;
      });

      if (!isOccupied) {
        slots.push({ start: new Date(current), end: slotEnd });
      }

      current = new Date(current.getTime() + 30 * 60000);
    }

    return { date, duration, slots };
  }

  async createAppointment(data: {
    tenantId: string;
    agentId?: string;
    customerId: string;
    type: string;
    title: string;
    description?: string;
    startTime: string;
    endTime: string;
    location?: string;
  }) {
    const start = new Date(data.startTime);
    const end = new Date(data.endTime);

    if (start >= end) {
      throw new BadRequestException('Start time must be before end time');
    }

    if (start < new Date()) {
      throw new BadRequestException('Cannot create appointment in the past');
    }

    const conflict = await this.prisma.appointment.findFirst({
      where: {
        tenantId: data.tenantId,
        status: { not: AppointmentStatus.CANCELLED },
        startTime: { lt: end },
        endTime: { gt: start },
        ...(data.agentId ? { agentId: data.agentId } : {}),
      },
    });

    if (conflict) {
      throw new BadRequestException('Time slot conflicts with an existing appointment');
    }

    const appointment = await this.prisma.appointment.create({
      data: {
        tenantId: data.tenantId,
        agentId: data.agentId || null,
        customerId: data.customerId,
        type: data.type,
        title: data.title,
        description: data.description || null,
        startTime: start,
        endTime: end,
        location: data.location || null,
        status: AppointmentStatus.SCHEDULED,
      },
    });

    return appointment;
  }

  async updateAppointment(id: string, tenantId: string, data: {
    type?: string;
    title?: string;
    description?: string;
    startTime?: string;
    endTime?: string;
    status?: string;
    location?: string;
  }) {
    const appointment = await this.prisma.appointment.findFirst({
      where: { id, tenantId },
    });

    if (!appointment) {
      throw new NotFoundException('Appointment not found');
    }

    const updateData: any = {};
    if (data.type) updateData.type = data.type;
    if (data.title) updateData.title = data.title;
    if (data.description !== undefined) updateData.description = data.description;
    if (data.location !== undefined) updateData.location = data.location;
    if (data.status) updateData.status = data.status;
    if (data.startTime) updateData.startTime = new Date(data.startTime);
    if (data.endTime) updateData.endTime = new Date(data.endTime);

    if (data.startTime && data.endTime) {
      const start = new Date(data.startTime);
      const end = new Date(data.endTime);
      if (start >= end) {
        throw new BadRequestException('Start time must be before end time');
      }

      const conflict = await this.prisma.appointment.findFirst({
        where: {
          id: { not: id },
          tenantId,
          status: { not: AppointmentStatus.CANCELLED },
          startTime: { lt: end },
          endTime: { gt: start },
        },
      });

      if (conflict) {
        throw new BadRequestException('Time slot conflicts with an existing appointment');
      }
    }

    return this.prisma.appointment.update({
      where: { id },
      data: updateData,
    });
  }

  async cancelAppointment(id: string, tenantId: string) {
    const appointment = await this.prisma.appointment.findFirst({
      where: { id, tenantId },
    });

    if (!appointment) {
      throw new NotFoundException('Appointment not found');
    }

    return this.prisma.appointment.update({
      where: { id },
      data: { status: AppointmentStatus.CANCELLED },
    });
  }

  async getAppointments(tenantId: string, filters: {
    status?: string;
    type?: string;
    agentId?: string;
    customerId?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }) {
    const page = filters.page || 1;
    const limit = filters.limit || 20;
    const skip = (page - 1) * limit;

    const where: any = { tenantId };
    if (filters.status) where.status = filters.status;
    if (filters.type) where.type = filters.type;
    if (filters.agentId) where.agentId = filters.agentId;
    if (filters.customerId) where.customerId = filters.customerId;
    if (filters.startDate || filters.endDate) {
      where.startTime = {};
      if (filters.startDate) where.startTime.gte = new Date(filters.startDate);
      if (filters.endDate) where.startTime.lte = new Date(filters.endDate);
    }

    const [appointments, total] = await Promise.all([
      this.prisma.appointment.findMany({
        where,
        orderBy: { startTime: 'asc' },
        skip,
        take: limit,
      }),
      this.prisma.appointment.count({ where }),
    ]);

    return {
      data: appointments,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getUpcomingAppointments(tenantId: string, customerId?: string) {
    const now = new Date();

    return this.prisma.appointment.findMany({
      where: {
        tenantId,
        startTime: { gte: now },
        status: { in: [AppointmentStatus.SCHEDULED, AppointmentStatus.CONFIRMED] },
        ...(customerId ? { customerId } : {}),
      },
      orderBy: { startTime: 'asc' },
      take: 10,
    });
  }

  async syncGoogleCalendar(tenantId: string) {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

    try {
      const events = await this.googleCalendar.getEvents(startOfMonth, endOfMonth);
      this.logger.log(`Synced ${events.length} Google Calendar events for tenant ${tenantId}`);
      return { synced: events.length, events };
    } catch (error) {
      this.logger.error(`Google Calendar sync failed: ${error.message}`);
      throw new BadRequestException('Failed to sync Google Calendar');
    }
  }

  async syncOutlookCalendar(tenantId: string) {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);

    this.logger.log(`Outlook Calendar sync triggered for tenant ${tenantId}`);
    return { synced: 0, message: 'Outlook sync initiated' };
  }
}

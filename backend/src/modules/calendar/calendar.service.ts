import { Injectable, Logger, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { CreateAppointmentDto, UpdateAppointmentDto, QueryAppointmentDto } from './dto';

@Injectable()
export class CalendarService {
  private readonly logger = new Logger(CalendarService.name);

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
  ) {}

  async getAvailableSlots(tenantId: string, date: string, duration: number = 30) {
    const targetDate = new Date(`${date}T00:00:00.000Z`);
    const startOfDay = new Date(`${date}T09:00:00.000Z`);
    const endOfDay = new Date(`${date}T18:00:00.000Z`);

    const existingAppointments = await this.prisma.appointment.findMany({
      where: {
        tenantId,
        date: targetDate,
        status: { not: 'CANCELLED' },
      },
      select: {
        startTime: true,
        endTime: true,
      },
      orderBy: { startTime: 'asc' },
    });

    const slots: Array<{ start: string; end: string; available: boolean }> = [];
    let current = new Date(startOfDay);

    while (current < endOfDay) {
      const slotEnd = new Date(current.getTime() + duration * 60 * 1000);

      if (slotEnd > endOfDay) break;

      const isOccupied = existingAppointments.some((apt) => {
        const aptStart = new Date(apt.startTime);
        const aptEnd = new Date(apt.endTime);
        return current < aptEnd && slotEnd > aptStart;
      });

      slots.push({
        start: current.toISOString(),
        end: slotEnd.toISOString(),
        available: !isOccupied,
      });

      current = new Date(current.getTime() + duration * 60 * 1000);
    }

    return { date, duration, slots };
  }

  async getAppointments(tenantId: string, query: QueryAppointmentDto) {
    const { page = 1, limit = 20, startDate, endDate, status, customerId, agentId, type } = query;
    const skip = (page - 1) * limit;

    const where: any = { tenantId };
    if (status) where.status = status;
    if (customerId) where.customerId = customerId;
    if (agentId) where.agentId = agentId;
    if (type) where.type = type;
    if (startDate || endDate) {
      where.date = {};
      if (startDate) where.date.gte = new Date(startDate);
      if (endDate) where.date.lte = new Date(endDate);
    }

    const [appointments, total] = await Promise.all([
      this.prisma.appointment.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
        include: {
          customer: { select: { id: true, name: true, email: true, phone: true } },
        },
      }),
      this.prisma.appointment.count({ where }),
    ]);

    return {
      data: appointments,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async getById(id: string, tenantId: string) {
    const appointment = await this.prisma.appointment.findFirst({
      where: { id, tenantId },
      include: {
        customer: { select: { id: true, name: true, email: true, phone: true } },
      },
    });
    if (!appointment) throw new NotFoundException(`Appointment ${id} not found`);
    return appointment;
  }

  async create(tenantId: string, data: CreateAppointmentDto) {
    const date = new Date(`${data.date}T00:00:00.000Z`);
    const startTime = new Date(`${data.date}T${data.startTime}:00.000Z`);
    const endTime = new Date(`${data.date}T${data.endTime}:00.000Z`);

    if (endTime <= startTime) {
      throw new BadRequestException('End time must be after start time');
    }

    const conflict = await this.prisma.appointment.findFirst({
      where: {
        tenantId,
        date,
        status: { not: 'CANCELLED' },
        startTime: { lt: endTime },
        endTime: { gt: startTime },
      },
    });

    if (conflict) {
      throw new ConflictException(
        `Time slot conflicts with existing appointment: ${conflict.title}`,
      );
    }

    const appointment = await this.prisma.appointment.create({
      data: {
        tenantId,
        date,
        startTime,
        endTime,
        customerId: data.customerId || undefined,
        agentId: data.agentId || undefined,
        title: data.title,
        description: data.description || undefined,
        type: data.type || 'MEETING',
        location: data.location || undefined,
        status: 'SCHEDULED',
      },
      include: {
        customer: { select: { id: true, name: true, email: true } },
      },
    });

    await this.redis.del(`calendar:${tenantId}:upcoming`);
    this.logger.log(`Appointment ${appointment.id} created for tenant ${tenantId}`);
    return appointment;
  }

  async update(id: string, tenantId: string, data: UpdateAppointmentDto) {
    const existing = await this.getById(id, tenantId);

    const updateData: any = {};
    if (data.date) updateData.date = new Date(`${data.date}T00:00:00.000Z`);
    if (data.startTime) updateData.startTime = new Date(`${data.date || existing.date.toISOString().split('T')[0]}T${data.startTime}:00.000Z`);
    if (data.endTime) updateData.endTime = new Date(`${data.date || existing.date.toISOString().split('T')[0]}T${data.endTime}:00.000Z`);
    if (data.title !== undefined) updateData.title = data.title;
    if (data.description !== undefined) updateData.description = data.description;
    if (data.type !== undefined) updateData.type = data.type;
    if (data.location !== undefined) updateData.location = data.location;
    if (data.status !== undefined) updateData.status = data.status;
    if (data.customerId !== undefined) updateData.customerId = data.customerId || null;
    if (data.agentId !== undefined) updateData.agentId = data.agentId || null;

    if (updateData.startTime && updateData.endTime && updateData.endTime <= updateData.startTime) {
      throw new BadRequestException('End time must be after start time');
    }

    const checkStart = updateData.startTime || existing.startTime;
    const checkEnd = updateData.endTime || existing.endTime;
    const checkDate = updateData.date || existing.date;

    const conflict = await this.prisma.appointment.findFirst({
      where: {
        tenantId,
        id: { not: id },
        date: checkDate,
        status: { not: 'CANCELLED' },
        startTime: { lt: checkEnd },
        endTime: { gt: checkStart },
      },
    });

    if (conflict) {
      throw new ConflictException(
        `Time slot conflicts with existing appointment: ${conflict.title}`,
      );
    }

    const updated = await this.prisma.appointment.update({
      where: { id },
      data: updateData,
      include: {
        customer: { select: { id: true, name: true, email: true } },
      },
    });

    await this.redis.del(`calendar:${tenantId}:upcoming`);
    return updated;
  }

  async cancel(id: string, tenantId: string) {
    const existing = await this.getById(id, tenantId);
    if (existing.status === 'CANCELLED') {
      throw new BadRequestException('Appointment is already cancelled');
    }

    const updated = await this.prisma.appointment.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });

    await this.redis.del(`calendar:${tenantId}:upcoming`);
    this.logger.log(`Appointment ${id} cancelled`);
    return updated;
  }

  async getUpcoming(tenantId: string, customerId?: string) {
    const cacheKey = `calendar:${tenantId}:upcoming${customerId ? `:${customerId}` : ''}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const where: any = {
      tenantId,
      date: { gte: new Date() },
      status: { in: ['SCHEDULED', 'CONFIRMED'] },
    };
    if (customerId) where.customerId = customerId;

    const appointments = await this.prisma.appointment.findMany({
      where,
      take: 10,
      orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
      include: {
        customer: { select: { id: true, name: true, email: true, phone: true } },
      },
    });

    await this.redis.set(cacheKey, JSON.stringify(appointments), 'EX', 300);
    return appointments;
  }
}

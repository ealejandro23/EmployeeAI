import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import {
  CreateCustomerDto,
  UpdateCustomerDto,
  QueryCustomerDto,
  QueryInteractionDto,
  LogInteractionDto,
} from './dto';

@Injectable()
export class CRMService {
  private readonly logger = new Logger(CRMService.name);

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
  ) {}

  async getCustomers(tenantId: string, query: QueryCustomerDto) {
    const { page = 1, limit = 20, search, stage, assignedTo, sortBy = 'createdAt', sortOrder = 'desc' } = query;
    const skip = (page - 1) * limit;

    const where: any = { tenantId };
    if (stage) where.stage = stage;
    if (assignedTo) where.assignedTo = assignedTo;
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search, mode: 'insensitive' } },
        { company: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [customers, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: {
          _count: { select: { interactions: true } },
        },
      }),
      this.prisma.customer.count({ where }),
    ]);

    return {
      data: customers,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async getById(id: string, tenantId: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, tenantId },
      include: {
        interactions: {
          orderBy: { createdAt: 'desc' },
          take: 50,
        },
        _count: { select: { interactions: true } },
      },
    });
    if (!customer) throw new NotFoundException(`Customer ${id} not found`);
    return customer;
  }

  async create(tenantId: string, data: CreateCustomerDto) {
    const customer = await this.prisma.customer.create({
      data: {
        tenantId,
        name: data.name,
        email: data.email,
        phone: data.phone || undefined,
        company: data.company || undefined,
        stage: data.stage || 'LEAD',
        notes: data.notes || undefined,
        tags: data.tags || undefined,
        source: data.source || undefined,
        assignedTo: data.assignedTo || undefined,
      },
    });

    this.logger.log(`Customer ${customer.id} created for tenant ${tenantId}`);
    return customer;
  }

  async update(id: string, tenantId: string, data: UpdateCustomerDto) {
    const existing = await this.prisma.customer.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException(`Customer ${id} not found`);

    const updateData: any = {};
    if (data.name !== undefined) updateData.name = data.name;
    if (data.email !== undefined) updateData.email = data.email;
    if (data.phone !== undefined) updateData.phone = data.phone || null;
    if (data.company !== undefined) updateData.company = data.company || null;
    if (data.stage !== undefined) updateData.stage = data.stage;
    if (data.notes !== undefined) updateData.notes = data.notes || null;
    if (data.tags !== undefined) updateData.tags = data.tags || null;
    if (data.source !== undefined) updateData.source = data.source || null;
    if (data.assignedTo !== undefined) updateData.assignedTo = data.assignedTo || null;

    return this.prisma.customer.update({
      where: { id },
      data: updateData,
    });
  }

  async delete(id: string, tenantId: string) {
    const existing = await this.prisma.customer.findFirst({ where: { id, tenantId } });
    if (!existing) throw new NotFoundException(`Customer ${id} not found`);

    await this.prisma.interaction.deleteMany({ where: { customerId: id } });
    await this.prisma.customer.delete({ where: { id } });

    this.logger.log(`Customer ${id} deleted`);
    return { deleted: true };
  }

  async search(tenantId: string, q: string) {
    if (!q || q.trim().length === 0) {
      return [];
    }

    const customers = await this.prisma.customer.findMany({
      where: {
        tenantId,
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { email: { contains: q, mode: 'insensitive' } },
          { phone: { contains: q, mode: 'insensitive' } },
          { company: { contains: q, mode: 'insensitive' } },
        ],
      },
      take: 20,
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        company: true,
        stage: true,
      },
    });

    return customers;
  }

  async getInteractions(customerId: string, query: QueryInteractionDto) {
    const { page = 1, limit = 20, type, sortOrder = 'desc' } = query;
    const skip = (page - 1) * limit;

    const where: any = { customerId };
    if (type) where.type = type;

    const [interactions, total] = await Promise.all([
      this.prisma.interaction.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: sortOrder },
      }),
      this.prisma.interaction.count({ where }),
    ]);

    return {
      data: interactions,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async logInteraction(
    customerId: string,
    type: string,
    channel?: string,
    subject?: string,
    content?: string,
    durationMinutes?: number,
  ) {
    const customer = await this.prisma.customer.findUnique({ where: { id: customerId } });
    if (!customer) throw new NotFoundException(`Customer ${customerId} not found`);

    const interaction = await this.prisma.interaction.create({
      data: {
        customerId,
        tenantId: customer.tenantId,
        type,
        channel: channel || undefined,
        subject: subject || undefined,
        content: content || undefined,
        durationMinutes: durationMinutes || undefined,
      },
    });

    this.logger.log(`Interaction logged for customer ${customerId}`);
    return interaction;
  }

  async updateStage(customerId: string, stage: string, tenantId: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId },
    });
    if (!customer) throw new NotFoundException(`Customer ${customerId} not found`);

    const previousStage = customer.stage;
    const updated = await this.prisma.customer.update({
      where: { id: customerId },
      data: { stage },
    });

    await this.prisma.interaction.create({
      data: {
        customerId,
        tenantId,
        type: 'NOTE',
        subject: 'Stage changed',
        content: `Stage changed from ${previousStage} to ${stage}`,
      },
    });

    this.logger.log(`Customer ${customerId} stage updated: ${previousStage} -> ${stage}`);
    return updated;
  }

  async getStats(tenantId: string) {
    const stageCounts = await this.prisma.customer.groupBy({
      by: ['stage'],
      where: { tenantId },
      _count: true,
    });

    const totalCustomers = await this.prisma.customer.count({ where: { tenantId } });

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const newThisMonth = await this.prisma.customer.count({
      where: {
        tenantId,
        createdAt: { gte: startOfMonth },
      },
    });

    const stages: Record<string, number> = {};
    for (const item of stageCounts) {
      stages[item.stage] = item._count;
    }

    return {
      totalCustomers,
      newThisMonth,
      stages,
    };
  }
}

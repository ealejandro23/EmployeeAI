import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { Prisma } from '@prisma/client';

@Injectable()
export class CrmService {
  private readonly logger = new Logger(CrmService.name);

  constructor(private prisma: PrismaService) {}

  async getCustomers(
    tenantId: string,
    filters: {
      status?: string;
      stage?: string;
      company?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const page = filters.page || 1;
    const limit = filters.limit || 20;
    const skip = (page - 1) * limit;

    const where: Prisma.CustomerWhereInput = {
      tenantId,
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.stage ? { stage: filters.stage } : {}),
      ...(filters.company ? { company: { contains: filters.company, mode: 'insensitive' } } : {}),
    };

    const [customers, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          interactions: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
      }),
      this.prisma.customer.count({ where }),
    ]);

    return {
      data: customers,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getCustomerById(id: string, tenantId: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, tenantId },
      include: {
        interactions: {
          orderBy: { createdAt: 'desc' },
          take: 50,
        },
      },
    });

    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    return customer;
  }

  async createCustomer(data: {
    tenantId: string;
    firstName: string;
    lastName: string;
    email?: string;
    phone?: string;
    company?: string;
    jobTitle?: string;
    stage?: string;
    notes?: string;
    customFields?: Record<string, string>;
  }) {
    if (data.email) {
      const existing = await this.prisma.customer.findFirst({
        where: {
          tenantId: data.tenantId,
          email: data.email,
        },
      });

      if (existing) {
        throw new BadRequestException('Customer with this email already exists');
      }
    }

    return this.prisma.customer.create({
      data: {
        tenantId: data.tenantId,
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email || null,
        phone: data.phone || null,
        company: data.company || null,
        jobTitle: data.jobTitle || null,
        stage: (data.stage as any) || 'new_lead',
        notes: data.notes || null,
        customFields: data.customFields || {},
        status: 'lead',
      },
    });
  }

  async updateCustomer(
    id: string,
    tenantId: string,
    data: {
      firstName?: string;
      lastName?: string;
      email?: string;
      phone?: string;
      company?: string;
      jobTitle?: string;
      status?: string;
      stage?: string;
      notes?: string;
      customFields?: Record<string, string>;
    },
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, tenantId },
    });

    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    if (data.email && data.email !== customer.email) {
      const existing = await this.prisma.customer.findFirst({
        where: {
          tenantId,
          email: data.email,
          id: { not: id },
        },
      });

      if (existing) {
        throw new BadRequestException('Customer with this email already exists');
      }
    }

    const updateData: any = {};
    if (data.firstName) updateData.firstName = data.firstName;
    if (data.lastName) updateData.lastName = data.lastName;
    if (data.email !== undefined) updateData.email = data.email;
    if (data.phone !== undefined) updateData.phone = data.phone;
    if (data.company !== undefined) updateData.company = data.company;
    if (data.jobTitle !== undefined) updateData.jobTitle = data.jobTitle;
    if (data.status) updateData.status = data.status;
    if (data.stage) updateData.stage = data.stage;
    if (data.notes !== undefined) updateData.notes = data.notes;
    if (data.customFields) updateData.customFields = data.customFields;

    return this.prisma.customer.update({
      where: { id },
      data: updateData,
    });
  }

  async deleteCustomer(id: string, tenantId: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, tenantId },
    });

    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    await this.prisma.interaction.deleteMany({ where: { customerId: id } });
    await this.prisma.customer.delete({ where: { id } });

    return { deleted: true, id };
  }

  async searchCustomers(tenantId: string, query: string) {
    const customers = await this.prisma.customer.findMany({
      where: {
        tenantId,
        OR: [
          { firstName: { contains: query, mode: 'insensitive' } },
          { lastName: { contains: query, mode: 'insensitive' } },
          { email: { contains: query, mode: 'insensitive' } },
          { company: { contains: query, mode: 'insensitive' } },
          { phone: { contains: query, mode: 'insensitive' } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    return customers;
  }

  async getCustomerInteractions(customerId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
    });

    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    return this.prisma.interaction.findMany({
      where: { customerId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async logInteraction(
    customerId: string,
    data: {
      type: string;
      subject: string;
      notes?: string;
      duration?: number;
      userId?: string;
    },
  ) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
    });

    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    return this.prisma.interaction.create({
      data: {
        customerId,
        tenantId: customer.tenantId,
        type: data.type,
        subject: data.subject,
        notes: data.notes || null,
        duration: data.duration || null,
        userId: data.userId || null,
      },
    });
  }

  async getCustomerStats(tenantId: string) {
    const [total, byStatus, byStage, recentInteractions] = await Promise.all([
      this.prisma.customer.count({ where: { tenantId } }),
      this.prisma.customer.groupBy({
        by: ['status'],
        where: { tenantId },
        _count: { id: true },
      }),
      this.prisma.customer.groupBy({
        by: ['stage'],
        where: { tenantId },
        _count: { id: true },
      }),
      this.prisma.interaction.count({
        where: {
          tenantId,
          createdAt: {
            gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
          },
        },
      }),
    ]);

    return {
      total,
      byStatus: byStatus.map((s) => ({ status: s.status, count: s._count.id })),
      byStage: byStage.map((s) => ({ stage: s.stage, count: s._count.id })),
      recentInteractions,
    };
  }

  async getPipelineStages(tenantId: string) {
    const stages = [
      'new_lead',
      'contacted',
      'qualified',
      'proposal',
      'negotiation',
      'closed_won',
      'closed_lost',
    ];

    const stageCounts = await this.prisma.customer.groupBy({
      by: ['stage'],
      where: { tenantId },
      _count: { id: true },
      _sum: { customFields: true },
    });

    const countsMap = new Map(stageCounts.map((s) => [s.stage, s._count.id]));

    return stages.map((stage) => ({
      stage,
      count: countsMap.get(stage) || 0,
    }));
  }

  async moveCustomerStage(customerId: string, stage: string, tenantId: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { id: customerId, tenantId },
    });

    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    return this.prisma.customer.update({
      where: { id: customerId },
      data: { stage },
    });
  }
}

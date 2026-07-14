import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { normalizePagination, buildPaginatedResponse, getSkip } from '../../../../libs/shared/src';
import Redis from 'ioredis';

@Injectable()
export class TenantService {
  private redis: Redis;

  constructor(private prisma: PrismaService) {
    this.redis = new Redis({
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
    });
  }

  async findAll(query: any) {
    const { page, limit, sortBy, sortOrder } = normalizePagination(query);
    const where = query.search ? { name: { contains: query.search, mode: 'insensitive' as const } } : {};

    const [total, tenants] = await Promise.all([
      this.prisma.tenant.count({ where }),
      this.prisma.tenant.findMany({
        where,
        include: { plan: true, _count: { select: { users: true, agents: true, customers: true } } },
        skip: getSkip(page, limit),
        take: limit,
        orderBy: { [sortBy]: sortOrder },
      }),
    ]);

    return buildPaginatedResponse(tenants, total, page, limit);
  }

  async findById(id: string) {
    const cached = await this.redis.get(`tenant:${id}`);
    if (cached) return JSON.parse(cached);

    const tenant = await this.prisma.tenant.findUnique({
      where: { id },
      include: {
        plan: true,
        integrations: { where: { isActive: true } },
        _count: { select: { users: true, agents: true, customers: true, conversations: true } },
      },
    });

    if (!tenant) throw new NotFoundException('Tenant not found');
    await this.redis.set(`tenant:${id}`, JSON.stringify(tenant), 'EX', 300);
    return tenant;
  }

  async create(data: any) {
    const slug = data.slug || this.generateSlug(data.name);

    const existing = await this.prisma.tenant.findUnique({ where: { slug } });
    if (existing) throw new ConflictException('Tenant with this slug already exists');

    const tenant = await this.prisma.tenant.create({
      data: {
        name: data.name,
        slug,
        domain: data.domain,
        industry: data.industry,
        phone: data.phone,
        email: data.email,
        address: data.address,
        timezone: data.timezone || 'America/Mexico_City',
        locale: data.locale || 'es-MX',
        planId: data.planId,
        settings: JSON.stringify(data.settings || {}),
        branding: JSON.stringify(data.branding || {}),
        aiConfig: JSON.stringify(data.aiConfig || {}),
      },
      include: { plan: true },
    });

    await this.redis.del(`tenant:${tenant.id}`);
    return tenant;
  }

  async update(id: string, data: any) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id } });
    if (!tenant) throw new NotFoundException('Tenant not found');

    const updated = await this.prisma.tenant.update({
      where: { id },
      data: {
        ...(data.name && { name: data.name }),
        ...(data.domain && { domain: data.domain }),
        ...(data.industry && { industry: data.industry }),
        ...(data.phone && { phone: data.phone }),
        ...(data.email && { email: data.email }),
        ...(data.address && { address: data.address }),
        ...(data.timezone && { timezone: data.timezone }),
        ...(data.locale && { locale: data.locale }),
        ...(data.planId && { planId: data.planId }),
        ...(data.isActive !== undefined && { isActive: data.isActive }),
        ...(data.settings && { settings: JSON.stringify(data.settings) }),
        ...(data.branding && { branding: JSON.stringify(data.branding) }),
        ...(data.whatsappConfig && { whatsappConfig: JSON.stringify(data.whatsappConfig) }),
        ...(data.voiceConfig && { voiceConfig: JSON.stringify(data.voiceConfig) }),
        ...(data.aiConfig && { aiConfig: JSON.stringify(data.aiConfig) }),
      },
      include: { plan: true },
    });

    await this.redis.del(`tenant:${id}`);
    return updated;
  }

  async delete(id: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id } });
    if (!tenant) throw new NotFoundException('Tenant not found');
    await this.prisma.tenant.delete({ where: { id } });
    await this.redis.del(`tenant:${id}`);
    return { success: true };
  }

  async getStats(id: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id } });
    if (!tenant) throw new NotFoundException('Tenant not found');

    const [users, agents, customers, conversations, messages] = await Promise.all([
      this.prisma.user.count({ where: { tenantId: id } }),
      this.prisma.aIAgent.count({ where: { tenantId: id } }),
      this.prisma.customer.count({ where: { tenantId: id } }),
      this.prisma.conversation.count({ where: { tenantId: id } }),
      this.prisma.message.count({ where: { conversation: { tenantId: id } } }),
    ]);

    return { users, agents, customers, conversations, messages };
  }

  private generateSlug(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
  }
}

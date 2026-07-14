import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { CreateTenantDto, UpdateTenantDto, PaginationDto } from './dto';

@Injectable()
export class TenantService {
  constructor(private prisma: PrismaService) {}

  async findAll(query: PaginationDto) {
    const { page = 1, limit = 20, search, sortBy = 'createdAt', sortOrder = 'desc' } = query;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { slug: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [tenants, total] = await Promise.all([
      this.prisma.tenant.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        include: { _count: { select: { users: true, chatSessions: true } } },
      }),
      this.prisma.tenant.count({ where }),
    ]);

    return {
      data: tenants,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findById(id: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id },
      include: {
        _count: { select: { users: true, chatSessions: true, knowledgeDocuments: true } },
        plan: true,
      },
    });
    if (!tenant) throw new NotFoundException('Tenant not found');
    return tenant;
  }

  async create(data: CreateTenantDto) {
    const slug = data.slug || this.generateSlug(data.name);

    const existing = await this.prisma.tenant.findUnique({ where: { slug } });
    if (existing) throw new ConflictException('Tenant with this slug already exists');

    return this.prisma.tenant.create({
      data: { ...data, slug },
    });
  }

  async update(id: string, data: UpdateTenantDto) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id } });
    if (!tenant) throw new NotFoundException('Tenant not found');

    if (data.name && !data.slug) {
      data.slug = this.generateSlug(data.name);
    }

    if (data.slug) {
      const existing = await this.prisma.tenant.findFirst({
        where: { slug: data.slug, id: { not: id } },
      });
      if (existing) throw new ConflictException('Tenant with this slug already exists');
    }

    return this.prisma.tenant.update({ where: { id }, data });
  }

  async delete(id: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id } });
    if (!tenant) throw new NotFoundException('Tenant not found');

    await this.prisma.tenant.delete({ where: { id } });
    return { message: 'Tenant deleted successfully' };
  }

  async getStats(id: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id } });
    if (!tenant) throw new NotFoundException('Tenant not found');

    const [userCount, activeUserCount, sessionCount, documentCount] = await Promise.all([
      this.prisma.user.count({ where: { tenantId: id } }),
      this.prisma.user.count({ where: { tenantId: id, isActive: true } }),
      this.prisma.chatSession.count({ where: { tenantId: id } }),
      this.prisma.knowledgeDocument.count({ where: { tenantId: id } }),
    ]);

    return {
      totalUsers: userCount,
      activeUsers: activeUserCount,
      totalSessions: sessionCount,
      totalDocuments: documentCount,
    };
  }

  private generateSlug(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .trim();
  }
}

import { Injectable, NotFoundException, ConflictException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { normalizePagination, buildPaginatedResponse, getSkip } from '../../../../libs/shared/src';
import Redis from 'ioredis';
import * as bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class UserService {
  private redis: Redis;

  constructor(private prisma: PrismaService) {
    this.redis = new Redis({
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
    });
  }

  async findAll(query: any, tenantId: string) {
    const { page, limit, sortBy, sortOrder } = normalizePagination(query);

    const where: any = { tenantId, isActive: true };

    if (query.search) {
      where.OR = [
        { firstName: { contains: query.search, mode: 'insensitive' } },
        { lastName: { contains: query.search, mode: 'insensitive' } },
        { email: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    if (query.role) {
      where.role = query.role;
    }

    if (query.isActive !== undefined) {
      where.isActive = query.isActive;
    }

    const [total, users] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          phone: true,
          avatar: true,
          role: true,
          isActive: true,
          lastLoginAt: true,
          createdAt: true,
          updatedAt: true,
        },
        skip: getSkip(page, limit),
        take: limit,
        orderBy: { [sortBy]: sortOrder },
      }),
    ]);

    return buildPaginatedResponse(users, total, page, limit);
  }

  async findById(id: string, tenantId: string) {
    const cacheKey = `user:${tenantId}:${id}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const user = await this.prisma.user.findFirst({
      where: { id, tenantId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        avatar: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
        tenant: { select: { id: true, name: true, slug: true } },
      },
    });

    if (!user) throw new NotFoundException('User not found');
    await this.redis.set(cacheKey, JSON.stringify(user), 'EX', 300);
    return user;
  }

  async update(id: string, tenantId: string, data: any) {
    const user = await this.prisma.user.findFirst({ where: { id, tenantId } });
    if (!user) throw new NotFoundException('User not found');

    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        ...(data.firstName !== undefined && { firstName: data.firstName }),
        ...(data.lastName !== undefined && { lastName: data.lastName }),
        ...(data.phone !== undefined && { phone: data.phone }),
        ...(data.avatar !== undefined && { avatar: data.avatar }),
      },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        avatar: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    await this.redis.del(`user:${tenantId}:${id}`);
    return updated;
  }

  async updateRole(id: string, tenantId: string, role: string, requesterRole: string) {
    if (requesterRole !== 'OWNER') {
      throw new ForbiddenException('Only the owner can change user roles');
    }

    const user = await this.prisma.user.findFirst({ where: { id, tenantId } });
    if (!user) throw new NotFoundException('User not found');
    if (user.role === 'OWNER') {
      throw new ForbiddenException('Cannot change the role of the owner');
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: { role },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        updatedAt: true,
      },
    });

    await this.redis.del(`user:${tenantId}:${id}`);
    return updated;
  }

  async delete(id: string, tenantId: string, requesterId: string) {
    const user = await this.prisma.user.findFirst({ where: { id, tenantId } });
    if (!user) throw new NotFoundException('User not found');
    if (user.role === 'OWNER') {
      throw new ForbiddenException('Cannot deactivate the owner');
    }
    if (user.id === requesterId) {
      throw new ForbiddenException('Cannot deactivate yourself');
    }

    await this.prisma.user.update({
      where: { id },
      data: { isActive: false },
    });

    await this.redis.del(`user:${tenantId}:${id}`);
    return { success: true, message: 'User deactivated successfully' };
  }

  async getStats(tenantId: string) {
    const cacheKey = `user:stats:${tenantId}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached);

    const [total, active, byRole, recentLogins] = await Promise.all([
      this.prisma.user.count({ where: { tenantId } }),
      this.prisma.user.count({ where: { tenantId, isActive: true } }),
      this.prisma.user.groupBy({
        by: ['role'],
        where: { tenantId, isActive: true },
        _count: { role: true },
      }),
      this.prisma.user.count({
        where: {
          tenantId,
          lastLoginAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
        },
      }),
    ]);

    const roleStats = byRole.reduce((acc, item) => {
      acc[item.role] = item._count.role;
      return acc;
    }, {} as Record<string, number>);

    const stats = {
      total,
      active,
      inactive: total - active,
      byRole: roleStats,
      activeLast7Days: recentLogins,
    };

    await this.redis.set(cacheKey, JSON.stringify(stats), 'EX', 120);
    return stats;
  }

  async inviteUser(email: string, role: string, tenantId: string, invitedById: string) {
    const existingUser = await this.prisma.user.findFirst({
      where: { email, tenantId },
    });
    if (existingUser) {
      throw new ConflictException('User with this email already exists in this tenant');
    }

    const existingInvitation = await this.prisma.invitation.findFirst({
      where: { email, tenantId, status: 'PENDING' },
    });
    if (existingInvitation) {
      throw new ConflictException('An active invitation already exists for this email');
    }

    const token = uuidv4();
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    const invitation = await this.prisma.invitation.create({
      data: {
        email,
        role: role || 'MEMBER',
        token,
        tenantId,
        invitedById,
        expiresAt,
        status: 'PENDING',
      },
    });

    return {
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      token: invitation.token,
      expiresAt: invitation.expiresAt,
      createdAt: invitation.createdAt,
    };
  }

  async listInvitations(tenantId: string, query: any) {
    const { page, limit } = normalizePagination(query);

    const where: any = { tenantId };
    if (query.status) where.status = query.status;
    if (query.search) {
      where.OR = [
        { email: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [total, invitations] = await Promise.all([
      this.prisma.invitation.count({ where }),
      this.prisma.invitation.findMany({
        where,
        select: {
          id: true,
          email: true,
          role: true,
          status: true,
          expiresAt: true,
          createdAt: true,
          invitedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
        skip: getSkip(page, limit),
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return buildPaginatedResponse(invitations, total, page, limit);
  }

  async acceptInvitation(token: string, data: { password: string; firstName?: string; lastName?: string }) {
    const invitation = await this.prisma.invitation.findFirst({
      where: { token, status: 'PENDING' },
    });

    if (!invitation) throw new NotFoundException('Invalid or expired invitation');
    if (new Date() > invitation.expiresAt) {
      await this.prisma.invitation.update({
        where: { id: invitation.id },
        data: { status: 'EXPIRED' },
      });
      throw new ConflictException('Invitation has expired');
    }

    const existingUser = await this.prisma.user.findFirst({
      where: { email: invitation.email, tenantId: invitation.tenantId },
    });
    if (existingUser) {
      throw new ConflictException('User already exists');
    }

    const hashedPassword = await bcrypt.hash(data.password, 12);

    const user = await this.prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          email: invitation.email,
          password: hashedPassword,
          firstName: data.firstName || '',
          lastName: data.lastName || '',
          role: invitation.role,
          tenantId: invitation.tenantId,
          isActive: true,
        },
      });

      await tx.invitation.update({
        where: { id: invitation.id },
        data: { status: 'ACCEPTED' },
      });

      return newUser;
    });

    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      tenantId: user.tenantId,
    };
  }

  async revokeInvitation(id: string, tenantId: string) {
    const invitation = await this.prisma.invitation.findFirst({
      where: { id, tenantId },
    });

    if (!invitation) throw new NotFoundException('Invitation not found');
    if (invitation.status !== 'PENDING') {
      throw new ConflictException('Can only revoke pending invitations');
    }

    await this.prisma.invitation.update({
      where: { id },
      data: { status: 'REVOKED' },
    });

    return { success: true, message: 'Invitation revoked successfully' };
  }
}

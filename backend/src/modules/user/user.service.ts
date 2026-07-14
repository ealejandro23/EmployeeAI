import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { UpdateUserDto, PaginationDto, UserRole } from './dto';
import { randomBytes } from 'crypto';
import * as bcrypt from 'bcryptjs';

@Injectable()
export class UserService {
  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
  ) {}

  async findAll(tenantId: string, query: PaginationDto) {
    const { page = 1, limit = 20, search, role, sortBy = 'createdAt', sortOrder = 'desc' } = query;
    const skip = (page - 1) * limit;

    const where: any = { tenantId };
    if (search) {
      where.OR = [
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (role) where.role = role;

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        select: { id: true, email: true, firstName: true, lastName: true, role: true, isActive: true, avatarUrl: true, createdAt: true, updatedAt: true },
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      data: users,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findById(id: string, tenantId: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, tenantId },
      select: { id: true, email: true, firstName: true, lastName: true, role: true, isActive: true, avatarUrl: true, tenantId: true, createdAt: true, updatedAt: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async update(id: string, tenantId: string, data: UpdateUserDto) {
    const user = await this.prisma.user.findFirst({ where: { id, tenantId } });
    if (!user) throw new NotFoundException('User not found');

    return this.prisma.user.update({
      where: { id },
      data,
      select: { id: true, email: true, firstName: true, lastName: true, role: true, avatarUrl: true, updatedAt: true },
    });
  }

  async updateRole(id: string, tenantId: string, role: UserRole) {
    const user = await this.prisma.user.findFirst({ where: { id, tenantId } });
    if (!user) throw new NotFoundException('User not found');
    if (user.role === 'OWNER') throw new BadRequestException('Cannot change the role of the owner');

    return this.prisma.user.update({
      where: { id },
      data: { role },
      select: { id: true, email: true, firstName: true, lastName: true, role: true },
    });
  }

  async deactivate(id: string, tenantId: string) {
    const user = await this.prisma.user.findFirst({ where: { id, tenantId } });
    if (!user) throw new NotFoundException('User not found');
    if (user.role === 'OWNER') throw new BadRequestException('Cannot deactivate the owner');

    return this.prisma.user.update({
      where: { id },
      data: { isActive: false },
      select: { id: true, email: true, isActive: true },
    });
  }

  async getStats(tenantId: string) {
    const [totalUsers, activeUsers, ownerCount, adminCount, memberCount] = await Promise.all([
      this.prisma.user.count({ where: { tenantId } }),
      this.prisma.user.count({ where: { tenantId, isActive: true } }),
      this.prisma.user.count({ where: { tenantId, role: 'OWNER' } }),
      this.prisma.user.count({ where: { tenantId, role: 'ADMIN' } }),
      this.prisma.user.count({ where: { tenantId, role: 'MEMBER' } }),
    ]);

    return { totalUsers, activeUsers, inactiveUsers: totalUsers - activeUsers, ownerCount, adminCount, memberCount };
  }

  async invite(tenantId: string, email: string, role: UserRole = UserRole.MEMBER) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('Tenant not found');

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException('User with this email already exists');

    const existingInvite = await this.prisma.invitation.findFirst({
      where: { email, tenantId, status: 'PENDING' },
    });
    if (existingInvite) throw new ConflictException('Invitation already pending for this email');

    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const invitation = await this.prisma.invitation.create({
      data: { tenantId, email, role, token, expiresAt },
    });

    return { message: 'Invitation sent successfully', invitationId: invitation.id };
  }

  async listInvitations(tenantId: string) {
    return this.prisma.invitation.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, email: true, role: true, status: true, expiresAt: true, createdAt: true },
    });
  }

  async acceptInvitation(token: string, firstName: string, lastName: string, password: string) {
    const invitation = await this.prisma.invitation.findUnique({ where: { token } });
    if (!invitation) throw new NotFoundException('Invalid invitation');
    if (invitation.status !== 'PENDING') throw new BadRequestException('Invitation already used');
    if (new Date() > invitation.expiresAt) throw new BadRequestException('Invitation expired');

    const existingUser = await this.prisma.user.findUnique({ where: { email: invitation.email } });
    if (existingUser) throw new ConflictException('User already exists');

    const hashedPassword = await bcrypt.hash(password, 12);

    const [user] = await this.prisma.$transaction([
      this.prisma.user.create({
        data: {
          tenantId: invitation.tenantId,
          email: invitation.email,
          password: hashedPassword,
          firstName,
          lastName,
          role: invitation.role,
        },
        select: { id: true, email: true, firstName: true, lastName: true, role: true, tenantId: true },
      }),
      this.prisma.invitation.update({
        where: { id: invitation.id },
        data: { status: 'ACCEPTED' },
      }),
    ]);

    return user;
  }

  async revokeInvitation(id: string, tenantId: string) {
    const invitation = await this.prisma.invitation.findFirst({ where: { id, tenantId } });
    if (!invitation) throw new NotFoundException('Invitation not found');
    if (invitation.status !== 'PENDING') throw new BadRequestException('Invitation already processed');

    await this.prisma.invitation.update({
      where: { id },
      data: { status: 'REVOKED' },
    });

    return { message: 'Invitation revoked successfully' };
  }
}

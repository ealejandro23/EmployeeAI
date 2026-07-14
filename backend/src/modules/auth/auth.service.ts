import { Injectable, ConflictException, UnauthorizedException, NotFoundException, BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../common/database/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { randomBytes } from 'crypto';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private config: ConfigService,
    private redis: RedisService,
  ) {}

  async register(
    tenantId: string,
    email: string,
    password: string,
    firstName: string,
    lastName: string,
    role?: string,
  ) {
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException('Email already registered');

    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('Tenant not found');

    const hashedPassword = await bcrypt.hash(password, 12);

    const user = await this.prisma.user.create({
      data: {
        tenantId,
        email,
        password: hashedPassword,
        firstName,
        lastName,
        role: role || 'MEMBER',
      },
      select: { id: true, email: true, firstName: true, lastName: true, role: true, tenantId: true },
    });

    return user;
  }

  async login(email: string, password: string, userAgent?: string, ipAddress?: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !user.isActive) throw new UnauthorizedException('Invalid credentials');

    const passwordValid = await bcrypt.compare(password, user.password);
    if (!passwordValid) throw new UnauthorizedException('Invalid credentials');

    const tokens = await this.generateTokens(user.id, user.email, user.role, user.tenantId);
    await this.storeRefreshToken(user.id, tokens.refreshToken);

    await this.prisma.loginHistory.create({
      data: { userId: user.id, userAgent, ipAddress, successful: true },
    });

    return {
      ...tokens,
      user: { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, role: user.role, tenantId: user.tenantId },
    };
  }

  async refreshTokens(refreshToken: string) {
    const payload = this.jwt.verify(refreshToken, {
      secret: this.config.get('JWT_REFRESH_SECRET', 'dev-refresh-secret'),
    });

    const stored = await this.redis.get(`refresh:${payload.sub}`);
    if (!stored || stored !== refreshToken) throw new UnauthorizedException('Invalid refresh token');

    await this.redis.del(`refresh:${payload.sub}`);

    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user || !user.isActive) throw new UnauthorizedException('User not found');

    const tokens = await this.generateTokens(user.id, user.email, user.role, user.tenantId);
    await this.storeRefreshToken(user.id, tokens.refreshToken);

    return tokens;
  }

  async logout(refreshToken: string) {
    try {
      const payload = this.jwt.verify(refreshToken, {
        secret: this.config.get('JWT_REFRESH_SECRET', 'dev-refresh-secret'),
      });
      await this.redis.del(`refresh:${payload.sub}`);
    } catch {}
    return { message: 'Logged out successfully' };
  }

  async logoutAll(userId: string) {
    const pattern = `refresh:${userId}`;
    const keys = await this.redis.keys(pattern);
    if (keys.length > 0) await this.redis.del(...keys);
    return { message: 'Logged out from all devices' };
  }

  async forgotPassword(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) return { message: 'If the email exists, a reset link has been sent' };

    const token = randomBytes(32).toString('hex');
    const hashedToken = await bcrypt.hash(token, 10);
    await this.redis.set(`reset:${user.id}`, hashedToken, 'EX', 3600);

    return { message: 'If the email exists, a reset link has been sent', resetToken: token };
  }

  async resetPassword(token: string, newPassword: string) {
    const keys = await this.redis.keys('reset:*');
    for (const key of keys) {
      const userId = key.replace('reset:', '');
      const hashedToken = await this.redis.get(key);
      if (hashedToken && await bcrypt.compare(token, hashedToken)) {
        const hashedPassword = await bcrypt.hash(newPassword, 12);
        await this.prisma.user.update({ where: { id: userId }, data: { password: hashedPassword } });
        await this.redis.del(key);
        return { message: 'Password reset successfully' };
      }
    }
    throw new BadRequestException('Invalid or expired reset token');
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const valid = await bcrypt.compare(currentPassword, user.password);
    if (!valid) throw new UnauthorizedException('Current password is incorrect');

    const hashedPassword = await bcrypt.hash(newPassword, 12);
    await this.prisma.user.update({ where: { id: userId }, data: { password: hashedPassword } });

    await this.redis.del(`refresh:${userId}`);

    return { message: 'Password changed successfully' };
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, firstName: true, lastName: true, role: true, tenantId: true, createdAt: true, updatedAt: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  private async generateTokens(userId: string, email: string, role: string, tenantId: string) {
    const payload = { sub: userId, email, role, tenantId };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(payload, {
        secret: this.config.get('JWT_SECRET', 'dev-secret'),
        expiresIn: this.config.get('JWT_EXPIRES_IN', '15m'),
      }),
      this.jwt.signAsync(payload, {
        secret: this.config.get('JWT_REFRESH_SECRET', 'dev-refresh-secret'),
        expiresIn: this.config.get('JWT_REFRESH_EXPIRES_IN', '7d'),
      }),
    ]);

    return { accessToken, refreshToken };
  }

  private async storeRefreshToken(userId: string, refreshToken: string) {
    const ttl = this.config.get('JWT_REFRESH_EXPIRES_IN', '7d');
    const ttlSeconds = ttl.includes('d') ? parseInt(ttl) * 86400 : parseInt(ttl) * 60;
    await this.redis.set(`refresh:${userId}`, refreshToken, 'EX', ttlSeconds);
  }
}

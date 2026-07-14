import { Injectable } from '@nestjs/common';
import { UserService } from '../user/user.service';

@Injectable()
export class InvitationService {
  constructor(private userService: UserService) {}

  async create(dto: { email: string; role?: string }, tenantId: string, invitedById: string) {
    return this.userService.inviteUser(dto.email, dto.role || 'MEMBER', tenantId, invitedById);
  }

  async findAll(tenantId: string, query: any) {
    return this.userService.listInvitations(tenantId, query);
  }

  async accept(token: string, data: { password: string; firstName?: string; lastName?: string }) {
    return this.userService.acceptInvitation(token, data);
  }

  async revoke(id: string, tenantId: string) {
    return this.userService.revokeInvitation(id, tenantId);
  }
}

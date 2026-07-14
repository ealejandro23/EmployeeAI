import { Controller, Get, Post, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { InvitationService } from './invitation.service';
import { InviteUserDto, AcceptInvitationDto, InvitationQueryDto } from '../user/dto';
import { TenantId, CurrentUser, Public, Roles, JwtAuthGuard, RolesGuard } from '../../../../libs/shared/src';

@ApiTags('Invitations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('invitations')
export class InvitationController {
  constructor(private invitationService: InvitationService) {}

  @Post()
  @Roles('OWNER', 'ADMIN')
  @ApiOperation({ summary: 'Send invitation to join tenant' })
  create(
    @Body() dto: InviteUserDto,
    @TenantId() tenantId: string,
    @CurrentUser('id') userId: string,
  ) {
    return this.invitationService.create(dto, tenantId, userId);
  }

  @Get()
  @Roles('OWNER', 'ADMIN')
  @ApiOperation({ summary: 'List all invitations' })
  findAll(@Query() query: InvitationQueryDto, @TenantId() tenantId: string) {
    return this.invitationService.findAll(tenantId, query);
  }

  @Post('accept')
  @Public()
  @ApiOperation({ summary: 'Accept invitation and create account' })
  accept(@Body() dto: AcceptInvitationDto) {
    return this.invitationService.accept(dto.token, {
      password: dto.password,
      firstName: dto.firstName,
      lastName: dto.lastName,
    });
  }

  @Post(':id/revoke')
  @Roles('OWNER', 'ADMIN')
  @ApiOperation({ summary: 'Revoke invitation' })
  revoke(@Param('id') id: string, @TenantId() tenantId: string) {
    return this.invitationService.revoke(id, tenantId);
  }
}

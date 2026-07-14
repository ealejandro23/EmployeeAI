import { Controller, Get, Post, Put, Delete, Body, Param, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { UserService } from './user.service';
import { UpdateUserDto, UpdateRoleDto, InviteUserDto, AcceptInvitationDto, PaginationDto } from './dto';

@UseGuards(AuthGuard('jwt'))
@Controller('users')
export class UserController {
  constructor(private userService: UserService) {}

  @Get()
  findAll(@Req() req: any, @Query() query: PaginationDto) {
    return this.userService.findAll(req.user.tenantId, query);
  }

  @Get('stats')
  getStats(@Req() req: any) {
    return this.userService.getStats(req.user.tenantId);
  }

  @Get(':id')
  findById(@Req() req: any, @Param('id') id: string) {
    return this.userService.findById(id, req.user.tenantId);
  }

  @Put(':id')
  update(@Req() req: any, @Param('id') id: string, @Body() dto: UpdateUserDto) {
    return this.userService.update(id, req.user.tenantId, dto);
  }

  @Put(':id/role')
  updateRole(@Req() req: any, @Param('id') id: string, @Body() dto: UpdateRoleDto) {
    return this.userService.updateRole(id, req.user.tenantId, dto.role);
  }

  @Delete(':id')
  deactivate(@Req() req: any, @Param('id') id: string) {
    return this.userService.deactivate(id, req.user.tenantId);
  }

  @Post('invite')
  invite(@Req() req: any, @Body() dto: InviteUserDto) {
    return this.userService.invite(req.user.tenantId, dto.email, dto.role);
  }

  @Get('invitations')
  listInvitations(@Req() req: any) {
    return this.userService.listInvitations(req.user.tenantId);
  }

  @Post('invitations/accept')
  acceptInvitation(@Body() dto: AcceptInvitationDto) {
    return this.userService.acceptInvitation(dto.token, dto.firstName, dto.lastName, dto.password);
  }

  @Post('invitations/:id/revoke')
  revokeInvitation(@Req() req: any, @Param('id') id: string) {
    return this.userService.revokeInvitation(id, req.user.tenantId);
  }
}

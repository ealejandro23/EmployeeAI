import { Controller, Get, Put, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { UserService } from './user.service';
import { UpdateUserDto, UpdateUserRoleDto, UserQueryDto } from './dto';
import { TenantId, CurrentUser, Roles, JwtAuthGuard, RolesGuard } from '../../../../libs/shared/src';

@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('users')
export class UserController {
  constructor(private userService: UserService) {}

  @Get()
  @Roles('OWNER', 'ADMIN', 'MANAGER')
  @ApiOperation({ summary: 'List users in tenant' })
  findAll(@Query() query: UserQueryDto, @TenantId() tenantId: string) {
    return this.userService.findAll(query, tenantId);
  }

  @Get('stats')
  @Roles('OWNER', 'ADMIN')
  @ApiOperation({ summary: 'Get user statistics' })
  getStats(@TenantId() tenantId: string) {
    return this.userService.getStats(tenantId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get user by ID' })
  findOne(@Param('id') id: string, @TenantId() tenantId: string) {
    return this.userService.findById(id, tenantId);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update user profile' })
  update(@Param('id') id: string, @Body() dto: UpdateUserDto, @TenantId() tenantId: string) {
    return this.userService.update(id, tenantId, dto);
  }

  @Put(':id/role')
  @Roles('OWNER')
  @ApiOperation({ summary: 'Update user role (owner only)' })
  updateRole(
    @Param('id') id: string,
    @Body() dto: UpdateUserRoleDto,
    @TenantId() tenantId: string,
    @CurrentUser('role') requesterRole: string,
  ) {
    return this.userService.updateRole(id, tenantId, dto.role, requesterRole);
  }

  @Delete(':id')
  @Roles('OWNER', 'ADMIN')
  @ApiOperation({ summary: 'Deactivate user' })
  delete(
    @Param('id') id: string,
    @TenantId() tenantId: string,
    @CurrentUser('id') requesterId: string,
  ) {
    return this.userService.delete(id, tenantId, requesterId);
  }
}

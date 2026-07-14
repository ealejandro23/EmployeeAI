import { Controller, Get, Post, Put, Delete, Body, Param, Query, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { TenantService } from './tenant.service';
import { CreateTenantDto, UpdateTenantDto, PaginationDto } from './dto';

@UseGuards(AuthGuard('jwt'))
@Controller('tenants')
export class TenantController {
  constructor(private tenantService: TenantService) {}

  @Get()
  findAll(@Query() query: PaginationDto) {
    return this.tenantService.findAll(query);
  }

  @Get(':id')
  findById(@Param('id') id: string) {
    return this.tenantService.findById(id);
  }

  @Post()
  create(@Body() dto: CreateTenantDto) {
    return this.tenantService.create(dto);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: UpdateTenantDto) {
    return this.tenantService.update(id, dto);
  }

  @Delete(':id')
  delete(@Param('id') id: string) {
    return this.tenantService.delete(id);
  }

  @Get(':id/stats')
  getStats(@Param('id') id: string) {
    return this.tenantService.getStats(id);
  }
}

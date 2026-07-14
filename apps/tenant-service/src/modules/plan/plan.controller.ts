import { Controller, Get, Post, Put, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PlanService } from './plan.service';
import { JwtAuthGuard, Roles } from '../../../../libs/shared/src';

@ApiTags('Plans')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('plans')
export class PlanController {
  constructor(private planService: PlanService) {}

  @Get()
  @ApiOperation({ summary: 'List all plans' })
  findAll() { return this.planService.findAll(); }

  @Get(':id')
  @ApiOperation({ summary: 'Get plan by ID' })
  findById(@Param('id') id: string) { return this.planService.findById(id); }

  @Post()
  @Roles('OWNER')
  @ApiOperation({ summary: 'Create plan' })
  create(@Body() data: any) { return this.planService.create(data); }

  @Put(':id')
  @Roles('OWNER')
  @ApiOperation({ summary: 'Update plan' })
  update(@Param('id') id: string, @Body() data: any) { return this.planService.update(id, data); }

  @Delete(':id')
  @Roles('OWNER')
  @ApiOperation({ summary: 'Delete plan' })
  delete(@Param('id') id: string) { return this.planService.delete(id); }
}

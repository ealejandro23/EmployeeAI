import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { CrmService } from './crm.service';
import {
  CreateCustomerDto,
  UpdateCustomerDto,
  LogInteractionDto,
  GetCustomersDto,
} from './dto';

@ApiTags('crm')
@Controller('customers')
export class CrmController {
  constructor(private readonly crmService: CrmService) {}

  @Get()
  @ApiOperation({ summary: 'List customers' })
  async getCustomers(
    @Query('tenantId') tenantId: string,
    @Query() filters: GetCustomersDto,
  ) {
    return this.crmService.getCustomers(tenantId, filters);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Get customer statistics' })
  async getStats(@Query('tenantId') tenantId: string) {
    return this.crmService.getCustomerStats(tenantId);
  }

  @Get('search')
  @ApiOperation({ summary: 'Search customers' })
  @ApiQuery({ name: 'q', required: true, description: 'Search query' })
  async searchCustomers(
    @Query('tenantId') tenantId: string,
    @Query('q') query: string,
  ) {
    return this.crmService.searchCustomers(tenantId, query);
  }

  @Get('pipeline')
  @ApiOperation({ summary: 'Get pipeline stages with customer counts' })
  async getPipelineStages(@Query('tenantId') tenantId: string) {
    return this.crmService.getPipelineStages(tenantId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get customer by ID' })
  async getCustomer(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('tenantId') tenantId: string,
  ) {
    return this.crmService.getCustomerById(id, tenantId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new customer' })
  async createCustomer(@Body() dto: CreateCustomerDto) {
    return this.crmService.createCustomer(dto);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a customer' })
  async updateCustomer(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('tenantId') tenantId: string,
    @Body() dto: UpdateCustomerDto,
  ) {
    return this.crmService.updateCustomer(id, tenantId, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a customer' })
  async deleteCustomer(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('tenantId') tenantId: string,
  ) {
    return this.crmService.deleteCustomer(id, tenantId);
  }

  @Get(':id/interactions')
  @ApiOperation({ summary: 'Get customer interactions' })
  async getInteractions(@Param('id', ParseUUIDPipe) id: string) {
    return this.crmService.getCustomerInteractions(id);
  }

  @Post(':id/interactions')
  @ApiOperation({ summary: 'Log a customer interaction' })
  async logInteraction(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LogInteractionDto,
  ) {
    return this.crmService.logInteraction(id, dto);
  }

  @Put(':id/stage')
  @ApiOperation({ summary: 'Move customer to a pipeline stage' })
  async moveStage(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('stage') stage: string,
    @Query('tenantId') tenantId: string,
  ) {
    return this.crmService.moveCustomerStage(id, stage, tenantId);
  }
}

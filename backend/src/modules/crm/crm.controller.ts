import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CRMService } from './crm.service';
import {
  CreateCustomerDto,
  UpdateCustomerDto,
  UpdateCustomerStageDto,
  LogInteractionDto,
  QueryCustomerDto,
  QueryInteractionDto,
} from './dto';

@ApiTags('CRM')
@ApiBearerAuth()
@Controller('customers')
export class CRMController {
  constructor(private readonly crmService: CRMService) {}

  @Get()
  @ApiOperation({ summary: 'List customers with pagination and filters' })
  async getCustomers(@Query() query: QueryCustomerDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.crmService.getCustomers(tenantId, query);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Get CRM statistics' })
  async getStats(@Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.crmService.getStats(tenantId);
  }

  @Get('search')
  @ApiOperation({ summary: 'Search customers by name, email, or phone' })
  async search(@Query('q') q: string, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.crmService.search(tenantId, q);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a customer by ID with interactions' })
  async getById(@Param('id') id: string, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.crmService.getById(id, tenantId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new customer' })
  async create(@Body() data: CreateCustomerDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.crmService.create(tenantId, data);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update a customer' })
  async update(
    @Param('id') id: string,
    @Body() data: UpdateCustomerDto,
    @Req() req: any,
  ) {
    const tenantId = req.user?.tenantId;
    return this.crmService.update(id, tenantId, data);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a customer' })
  async delete(@Param('id') id: string, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.crmService.delete(id, tenantId);
  }

  @Put(':id/stage')
  @ApiOperation({ summary: 'Update customer pipeline stage' })
  async updateStage(
    @Param('id') id: string,
    @Body() data: UpdateCustomerStageDto,
    @Req() req: any,
  ) {
    const tenantId = req.user?.tenantId;
    return this.crmService.updateStage(id, data.stage, tenantId);
  }

  @Get(':id/interactions')
  @ApiOperation({ summary: 'Get customer interactions' })
  async getInteractions(
    @Param('id') id: string,
    @Query() query: QueryInteractionDto,
  ) {
    return this.crmService.getInteractions(id, query);
  }

  @Post(':id/interactions')
  @ApiOperation({ summary: 'Log a customer interaction' })
  async logInteraction(
    @Param('id') id: string,
    @Body() data: LogInteractionDto,
  ) {
    return this.crmService.logInteraction(
      id,
      data.type,
      data.channel,
      data.subject,
      data.content,
      data.durationMinutes,
    );
  }
}

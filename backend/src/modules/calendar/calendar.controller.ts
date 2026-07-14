import { Controller, Get, Post, Put, Delete, Body, Param, Query, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { CalendarService } from './calendar.service';
import {
  CreateAppointmentDto,
  UpdateAppointmentDto,
  QueryAppointmentDto,
  GetAvailableSlotsDto,
} from './dto';

@ApiTags('Calendar')
@ApiBearerAuth()
@Controller('calendar')
export class CalendarController {
  constructor(private readonly calendarService: CalendarService) {}

  @Get('slots')
  @ApiOperation({ summary: 'Get available time slots for a given date' })
  async getAvailableSlots(@Query() query: GetAvailableSlotsDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.calendarService.getAvailableSlots(tenantId, query.date, query.duration);
  }

  @Get('appointments')
  @ApiOperation({ summary: 'List appointments with filters' })
  async getAppointments(@Query() query: QueryAppointmentDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.calendarService.getAppointments(tenantId, query);
  }

  @Get('appointments/upcoming')
  @ApiOperation({ summary: 'Get next 10 upcoming appointments' })
  async getUpcoming(@Query('customerId') customerId: string, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.calendarService.getUpcoming(tenantId, customerId);
  }

  @Get('appointments/:id')
  @ApiOperation({ summary: 'Get an appointment by ID' })
  async getById(@Param('id') id: string, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.calendarService.getById(id, tenantId);
  }

  @Post('appointments')
  @ApiOperation({ summary: 'Create a new appointment' })
  async create(@Body() data: CreateAppointmentDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.calendarService.create(tenantId, data);
  }

  @Put('appointments/:id')
  @ApiOperation({ summary: 'Update an appointment' })
  async update(
    @Param('id') id: string,
    @Body() data: UpdateAppointmentDto,
    @Req() req: any,
  ) {
    const tenantId = req.user?.tenantId;
    return this.calendarService.update(id, tenantId, data);
  }

  @Delete('appointments/:id')
  @ApiOperation({ summary: 'Cancel an appointment' })
  async cancel(@Param('id') id: string, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.calendarService.cancel(id, tenantId);
  }
}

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
import { CalendarService } from './calendar.service';
import {
  GetAvailableSlotsDto,
  CreateAppointmentDto,
  UpdateAppointmentDto,
  GetAppointmentsDto,
} from './dto';

@ApiTags('calendar')
@Controller('calendar')
export class CalendarController {
  constructor(private readonly calendarService: CalendarService) {}

  @Get('slots')
  @ApiOperation({ summary: 'Get available time slots for a given date' })
  async getAvailableSlots(
    @Query('tenantId') tenantId: string,
    @Query() query: GetAvailableSlotsDto,
  ) {
    return this.calendarService.getAvailableSlots(
      tenantId,
      query.date,
      query.duration,
      query.agentId,
    );
  }

  @Get('appointments')
  @ApiOperation({ summary: 'List appointments' })
  async getAppointments(
    @Query('tenantId') tenantId: string,
    @Query() filters: GetAppointmentsDto,
  ) {
    return this.calendarService.getAppointments(tenantId, filters);
  }

  @Post('appointments')
  @ApiOperation({ summary: 'Create a new appointment' })
  async createAppointment(@Body() dto: CreateAppointmentDto) {
    return this.calendarService.createAppointment(dto);
  }

  @Put('appointments/:id')
  @ApiOperation({ summary: 'Update an appointment' })
  async updateAppointment(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('tenantId') tenantId: string,
    @Body() dto: UpdateAppointmentDto,
  ) {
    return this.calendarService.updateAppointment(id, tenantId, dto);
  }

  @Delete('appointments/:id')
  @ApiOperation({ summary: 'Cancel an appointment' })
  async cancelAppointment(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('tenantId') tenantId: string,
  ) {
    return this.calendarService.cancelAppointment(id, tenantId);
  }

  @Get('appointments/upcoming')
  @ApiOperation({ summary: 'Get upcoming appointments' })
  async getUpcomingAppointments(
    @Query('tenantId') tenantId: string,
    @Query('customerId') customerId?: string,
  ) {
    return this.calendarService.getUpcomingAppointments(tenantId, customerId);
  }

  @Post('sync/google')
  @ApiOperation({ summary: 'Sync Google Calendar' })
  async syncGoogleCalendar(@Query('tenantId') tenantId: string) {
    return this.calendarService.syncGoogleCalendar(tenantId);
  }

  @Post('sync/outlook')
  @ApiOperation({ summary: 'Sync Outlook Calendar' })
  async syncOutlookCalendar(@Query('tenantId') tenantId: string) {
    return this.calendarService.syncOutlookCalendar(tenantId);
  }
}

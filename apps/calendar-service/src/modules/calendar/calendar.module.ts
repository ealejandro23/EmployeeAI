import { Module } from '@nestjs/common';
import { CalendarService } from './calendar.service';
import { CalendarController } from './calendar.controller';
import { GoogleCalendarService } from './integrations/google-calendar.service';
import { OutlookService } from './integrations/outlook.service';

@Module({
  controllers: [CalendarController],
  providers: [CalendarService, GoogleCalendarService, OutlookService],
  exports: [CalendarService],
})
export class CalendarModule {}

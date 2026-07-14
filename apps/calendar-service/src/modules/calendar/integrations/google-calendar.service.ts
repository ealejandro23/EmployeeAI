import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { google, calendar_v3 } from 'googleapis';

@Injectable()
export class GoogleCalendarService {
  private readonly logger = new Logger(GoogleCalendarService.name);
  private calendarClient: calendar_v3.Calendar;

  constructor(private configService: ConfigService) {
    const clientId = this.configService.get('GOOGLE_CLIENT_ID');
    const clientSecret = this.configService.get('GOOGLE_CLIENT_SECRET');
    const redirectUri = this.configService.get('GOOGLE_REDIRECT_URI');

    if (clientId && clientSecret) {
      const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
      this.calendarClient = google.calendar({ version: 'v3', auth: oauth2Client });
    }
  }

  getAuthUrl(tenantId: string): string {
    const oauth2Client = new google.auth.OAuth2(
      this.configService.get('GOOGLE_CLIENT_ID'),
      this.configService.get('GOOGLE_CLIENT_SECRET'),
      this.configService.get('GOOGLE_REDIRECT_URI'),
    );

    return oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: ['https://www.googleapis.com/auth/calendar'],
      state: tenantId,
    });
  }

  async setCredentials(accessToken: string, refreshToken: string) {
    const oauth2Client = new google.auth.OAuth2(
      this.configService.get('GOOGLE_CLIENT_ID'),
      this.configService.get('GOOGLE_CLIENT_SECRET'),
      this.configService.get('GOOGLE_REDIRECT_URI'),
    );

    oauth2Client.setCredentials({
      access_token: accessToken,
      refresh_token: refreshToken,
    });

    this.calendarClient = google.calendar({ version: 'v3', auth: oauth2Client });
  }

  async getEvents(
    timeMin: Date,
    timeMax: Date,
    calendarId: string = 'primary',
  ): Promise<calendar_v3.Schema$Event[]> {
    try {
      const response = await this.calendarClient.events.list({
        calendarId,
        timeMin: timeMin.toISOString(),
        timeMax: timeMax.toISOString(),
        singleEvents: true,
        orderBy: 'startTime',
      });

      return response.data.items || [];
    } catch (error) {
      this.logger.error(`Failed to fetch Google Calendar events: ${error.message}`);
      return [];
    }
  }

  async createEvent(
    event: {
      summary: string;
      description?: string;
      start: Date;
      end: Date;
      location?: string;
      attendees?: { email: string }[];
    },
    calendarId: string = 'primary',
  ): Promise<calendar_v3.Schema$Event | null> {
    try {
      const response = await this.calendarClient.events.insert({
        calendarId,
        requestBody: {
          summary: event.summary,
          description: event.description,
          location: event.location,
          start: { dateTime: event.start.toISOString() },
          end: { dateTime: event.end.toISOString() },
          attendees: event.attendees,
        },
      });

      return response.data;
    } catch (error) {
      this.logger.error(`Failed to create Google Calendar event: ${error.message}`);
      return null;
    }
  }

  async deleteEvent(eventId: string, calendarId: string = 'primary'): Promise<boolean> {
    try {
      await this.calendarClient.events.delete({
        calendarId,
        eventId,
      });
      return true;
    } catch (error) {
      this.logger.error(`Failed to delete Google Calendar event: ${error.message}`);
      return false;
    }
  }

  async updateEvent(
    eventId: string,
    updates: Partial<{
      summary: string;
      description: string;
      start: Date;
      end: Date;
      location: string;
    }>,
    calendarId: string = 'primary',
  ): Promise<calendar_v3.Schema$Event | null> {
    try {
      const requestBody: any = {};
      if (updates.summary) requestBody.summary = updates.summary;
      if (updates.description) requestBody.description = updates.description;
      if (updates.location) requestBody.location = updates.location;
      if (updates.start) requestBody.start = { dateTime: updates.start.toISOString() };
      if (updates.end) requestBody.end = { dateTime: updates.end.toISOString() };

      const response = await this.calendarClient.events.patch({
        calendarId,
        eventId,
        requestBody,
      });

      return response.data;
    } catch (error) {
      this.logger.error(`Failed to update Google Calendar event: ${error.message}`);
      return null;
    }
  }
}

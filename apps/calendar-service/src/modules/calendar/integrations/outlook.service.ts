import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from '@microsoft/microsoft-graph-client';

@Injectable()
export class OutlookService {
  private readonly logger = new Logger(OutlookService.name);

  constructor(private configService: ConfigService) {}

  private getClient(accessToken: string): Client {
    return Client.init({
      authProvider: (done) => {
        done(null, accessToken);
      },
    });
  }

  async getEvents(
    accessToken: string,
    startDate: Date,
    endDate: Date,
  ): Promise<any[]> {
    try {
      const client = this.getClient(accessToken);
      const response = await client
        .api('/me/calendarView')
        .query({
          startDateTime: startDate.toISOString(),
          endDateTime: endDate.toISOString(),
        })
        .header('Prefer', 'outlook.timezone="UTC"')
        .select('subject,start,end,location,isCancelled,id')
        .orderby('start/dateTime')
        .get();

      return response.value || [];
    } catch (error) {
      this.logger.error(`Failed to fetch Outlook events: ${error.message}`);
      return [];
    }
  }

  async createEvent(
    accessToken: string,
    event: {
      subject: string;
      body?: { contentType: string; content: string };
      start: { dateTime: string; timeZone: string };
      end: { dateTime: string; timeZone: string };
      location?: { displayName: string };
      attendees?: { emailAddress: { address: string }; type: string }[];
    },
  ): Promise<any | null> {
    try {
      const client = this.getClient(accessToken);
      const response = await client.api('/me/events').post(event);
      return response;
    } catch (error) {
      this.logger.error(`Failed to create Outlook event: ${error.message}`);
      return null;
    }
  }

  async deleteEvent(accessToken: string, eventId: string): Promise<boolean> {
    try {
      const client = this.getClient(accessToken);
      await client.api(`/me/events/${eventId}`).delete();
      return true;
    } catch (error) {
      this.logger.error(`Failed to delete Outlook event: ${error.message}`);
      return false;
    }
  }

  async updateEvent(
    accessToken: string,
    eventId: string,
    updates: Partial<{
      subject: string;
      body: { contentType: string; content: string };
      start: { dateTime: string; timeZone: string };
      end: { dateTime: string; timeZone: string };
      location: { displayName: string };
    }>,
  ): Promise<any | null> {
    try {
      const client = this.getClient(accessToken);
      const response = await client.api(`/me/events/${eventId}`).patch(updates);
      return response;
    } catch (error) {
      this.logger.error(`Failed to update Outlook event: ${error.message}`);
      return null;
    }
  }

  getAuthUrl(tenantId: string): string {
    const clientId = this.configService.get('OUTLOOK_CLIENT_ID');
    const redirectUri = this.configService.get('OUTLOOK_REDIRECT_URI');

    return `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?` +
      `client_id=${clientId}&` +
      `response_type=code&` +
      `redirect_uri=${encodeURIComponent(redirectUri)}&` +
      `scope=Calendars.ReadWrite offline_access&` +
      `state=${tenantId}`;
  }
}

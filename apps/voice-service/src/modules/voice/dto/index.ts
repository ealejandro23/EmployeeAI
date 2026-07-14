import { IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateCallDto {
  @ApiProperty({ example: '+14155551234', description: 'Caller ID / Twilio phone number' })
  @IsString()
  from: string;

  @ApiProperty({ example: '+5491123456789', description: 'Destination phone number' })
  @IsString()
  to: string;

  @ApiProperty({ example: 'tenant-uuid' })
  @IsString()
  tenantId: string;
}

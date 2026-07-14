import { IsString, IsOptional, IsArray, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class TemplateParameter {
  @ApiProperty({ example: 'text' })
  @IsString()
  type: string;

  @ApiProperty({ example: 'Juan' })
  @IsString()
  text: string;
}

export class SendWhatsAppDto {
  @ApiProperty({ example: 'tenant-uuid' })
  @IsString()
  tenantId: string;

  @ApiProperty({ example: '+5491123456789' })
  @IsString()
  to: string;

  @ApiProperty({ example: 'welcome_message' })
  @IsString()
  templateName: string;

  @ApiPropertyOptional({ type: [TemplateParameter] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TemplateParameter)
  parameters?: TemplateParameter[];
}

export class SendTextDto {
  @ApiProperty({ example: 'tenant-uuid' })
  @IsString()
  tenantId: string;

  @ApiProperty({ example: '+5491123456789' })
  @IsString()
  to: string;

  @ApiProperty({ example: 'Hello, how can we help you?' })
  @IsString()
  text: string;
}

export class SendMediaDto {
  @ApiProperty({ example: 'tenant-uuid' })
  @IsString()
  tenantId: string;

  @ApiProperty({ example: '+5491123456789' })
  @IsString()
  to: string;

  @ApiProperty({ example: 'image' })
  @IsString()
  type: string;

  @ApiProperty({ example: 'https://example.com/image.jpg' })
  @IsString()
  url: string;

  @ApiPropertyOptional({ example: 'Check this out!' })
  @IsOptional()
  @IsString()
  caption?: string;
}

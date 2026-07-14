import { IsString, IsOptional, IsEnum, IsArray, ValidateNested, IsObject } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum MediaContentType {
  IMAGE = 'image',
  VIDEO = 'video',
  AUDIO = 'audio',
  DOCUMENT = 'document',
}

export class SendTextDto {
  @ApiProperty({ example: '+1234567890' })
  @IsString()
  to: string;

  @ApiProperty({ example: 'Hello! How can we help you today?' })
  @IsString()
  text: string;
}

export class TemplateParamDto {
  @ApiProperty({ example: 'John' })
  @IsString()
  type: string;

  @ApiProperty({ example: 'John' })
  @IsString()
  text?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  image?: { link: string };

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  document?: { link: string };

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  video?: { link: string };
}

export class TemplateComponentDto {
  @ApiProperty({ example: 'body' })
  @IsString()
  type: string;

  @ApiProperty({ type: [TemplateParamDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TemplateParamDto)
  parameters: TemplateParamDto[];
}

export class SendTemplateDto {
  @ApiProperty({ example: '+1234567890' })
  @IsString()
  to: string;

  @ApiProperty({ example: 'hello_world' })
  @IsString()
  templateName: string;

  @ApiPropertyOptional({ example: 'en' })
  @IsOptional()
  @IsString()
  languageCode?: string;

  @ApiPropertyOptional({ type: [TemplateComponentDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TemplateComponentDto)
  components?: TemplateComponentDto[];
}

export class SendMediaDto {
  @ApiProperty({ example: '+1234567890' })
  @IsString()
  to: string;

  @ApiProperty({ enum: MediaContentType })
  @IsEnum(MediaContentType)
  type: MediaContentType;

  @ApiProperty({ example: 'https://example.com/image.jpg' })
  @IsString()
  url: string;

  @ApiPropertyOptional({ example: 'Check out this product' })
  @IsOptional()
  @IsString()
  caption?: string;
}

export class SendWhatsAppDto {
  @ApiProperty({ example: '+1234567890' })
  @IsString()
  to: string;

  @ApiProperty({ example: 'Hello! How can we help you today?' })
  @IsString()
  message: string;
}

import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UploadedFile,
  UseInterceptors,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiConsumes,
  ApiBody,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { KnowledgeService, SearchQuery } from './knowledge.service';
import {
  CreateDocumentDto,
  UpdateDocumentDto,
  SearchDocumentsDto,
  DocumentFiltersDto,
} from './dto';

@ApiTags('knowledge')
@ApiBearerAuth()
@Controller('knowledge')
export class KnowledgeController {
  constructor(private readonly knowledgeService: KnowledgeService) {}

  @Post('documents')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 50 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const allowedMimes = [
          'application/pdf',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'text/plain',
          'text/markdown',
          'text/csv',
          'application/json',
        ];
        if (allowedMimes.includes(file.mimetype)) {
          cb(null, true);
        } else {
          cb(new BadRequestException(`File type ${file.mimetype} not supported`), false);
        }
      },
    }),
  )
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Upload a document to the knowledge base' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        title: { type: 'string' },
        description: { type: 'string' },
        category: { type: 'string' },
        tags: { type: 'string', description: 'Comma-separated tags' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Document uploaded and processing started' })
  async uploadDocument(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: CreateDocumentDto,
  ) {
    if (!file) {
      throw new BadRequestException('File is required');
    }

    const tags = body.tags
      ? (typeof body.tags === 'string' ? body.tags.split(',').map((t) => t.trim()) : body.tags)
      : [];

    return this.knowledgeService.uploadDocument(
      body.tenantId,
      file,
      {
        title: body.title,
        description: body.description,
        category: body.category,
        tags,
      },
    );
  }

  @Get('documents')
  @ApiOperation({ summary: 'List documents in the knowledge base' })
  @ApiResponse({ status: 200, description: 'Documents listed successfully' })
  async getDocuments(
    @Query('tenantId') tenantId: string,
    @Query() filters: DocumentFiltersDto,
  ) {
    return this.knowledgeService.getDocuments(tenantId, {
      category: filters.category,
      tags: filters.tags,
      mimeType: filters.mimeType,
      status: filters.status,
      search: filters.search,
      page: filters.page,
      limit: filters.limit,
      createdAt: filters.startDate || filters.endDate
        ? {
            start: filters.startDate ? new Date(filters.startDate) : undefined,
            end: filters.endDate ? new Date(filters.endDate) : undefined,
          }
        : undefined,
    });
  }

  @Get('documents/:id')
  @ApiOperation({ summary: 'Get a document by ID' })
  @ApiResponse({ status: 200, description: 'Document retrieved successfully' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  async getDocument(
    @Param('id') id: string,
    @Query('tenantId') tenantId: string,
  ) {
    return this.knowledgeService.getDocumentById(id, tenantId);
  }

  @Put('documents/:id')
  @ApiOperation({ summary: 'Update a document' })
  @ApiResponse({ status: 200, description: 'Document updated successfully' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  async updateDocument(
    @Param('id') id: string,
    @Query('tenantId') tenantId: string,
    @Body() body: UpdateDocumentDto,
  ) {
    return this.knowledgeService.updateDocument(id, tenantId, body);
  }

  @Delete('documents/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a document and its embeddings' })
  @ApiResponse({ status: 200, description: 'Document deleted successfully' })
  @ApiResponse({ status: 404, description: 'Document not found' })
  async deleteDocument(
    @Param('id') id: string,
    @Query('tenantId') tenantId: string,
  ) {
    return this.knowledgeService.deleteDocument(id, tenantId);
  }

  @Post('documents/:id/reindex')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reindex a document (regenerate embeddings)' })
  @ApiResponse({ status: 200, description: 'Document reindexing started' })
  async reindexDocument(@Param('id') id: string) {
    return this.knowledgeService.reindexDocument(id);
  }

  @Post('search')
  @ApiOperation({ summary: 'Semantic search across the knowledge base' })
  @ApiResponse({ status: 200, description: 'Search results returned' })
  async search(@Body() body: SearchDocumentsDto) {
    const query: SearchQuery = {
      tenantId: body.tenantId,
      query: body.query,
      limit: body.limit,
      agentId: body.agentId,
      filters: {
        category: body.category,
        tags: body.tags,
      },
    };

    return this.knowledgeService.search(query);
  }
}

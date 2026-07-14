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
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiConsumes } from '@nestjs/swagger';
import { KnowledgeService } from './knowledge.service';
import {
  CreateKnowledgeDocumentDto,
  UpdateKnowledgeDocumentDto,
  QueryKnowledgeDocumentDto,
  KnowledgeSearchDto,
} from './dto';

@ApiTags('Knowledge Base')
@ApiBearerAuth()
@Controller('knowledge')
export class KnowledgeController {
  constructor(private readonly knowledgeService: KnowledgeService) {}

  @Get('documents')
  @ApiOperation({ summary: 'List knowledge documents' })
  async getDocuments(@Query() query: QueryKnowledgeDocumentDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.knowledgeService.getDocuments(tenantId, query);
  }

  @Get('documents/:id')
  @ApiOperation({ summary: 'Get a document by ID' })
  async getById(@Param('id') id: string, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.knowledgeService.getById(id, tenantId);
  }

  @Post('documents')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({ summary: 'Upload a knowledge document' })
  @ApiConsumes('multipart/form-data')
  async uploadDocument(
    @UploadedFile() file: Express.Multer.File,
    @Body() metadata: CreateKnowledgeDocumentDto,
    @Req() req: any,
  ) {
    const tenantId = req.user?.tenantId;
    return this.knowledgeService.uploadDocument(tenantId, file, metadata);
  }

  @Put('documents/:id')
  @ApiOperation({ summary: 'Update a document' })
  async update(
    @Param('id') id: string,
    @Body() data: UpdateKnowledgeDocumentDto,
    @Req() req: any,
  ) {
    const tenantId = req.user?.tenantId;
    return this.knowledgeService.update(id, tenantId, data);
  }

  @Delete('documents/:id')
  @ApiOperation({ summary: 'Delete a document and its embeddings' })
  async delete(@Param('id') id: string, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.knowledgeService.delete(id, tenantId);
  }

  @Post('documents/:id/reindex')
  @ApiOperation({ summary: 'Reindex a document' })
  async reindexDocument(@Param('id') id: string) {
    return this.knowledgeService.reindexDocument(id);
  }

  @Post('search')
  @ApiOperation({ summary: 'Semantic search across knowledge base' })
  async search(@Body() data: KnowledgeSearchDto, @Req() req: any) {
    const tenantId = req.user?.tenantId;
    return this.knowledgeService.search(tenantId, data.query, data.limit, data.agentId);
  }
}

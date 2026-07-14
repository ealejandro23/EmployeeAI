import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { RedisService } from '../../common/redis/redis.service';
import { ConfigService } from '@nestjs/config';
import {
  CreateKnowledgeDocumentDto,
  UpdateKnowledgeDocumentDto,
  QueryKnowledgeDocumentDto,
  KnowledgeSearchDto,
} from './dto';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class KnowledgeService {
  private readonly logger = new Logger(KnowledgeService.name);
  private qdrantClient: any = null;
  private openaiApiKey: string | null = null;

  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private config: ConfigService,
  ) {
    this.openaiApiKey = this.config.get('OPENAI_API_KEY') || null;
    this.initQdrant();
  }

  private async initQdrant() {
    const qdrantHost = this.config.get('QDRANT_HOST');
    if (qdrantHost) {
      try {
        const { QdrantClient } = await import('@qdrant/js-client-rest');
        this.qdrantClient = new QdrantClient({
          url: qdrantHost,
          apiKey: this.config.get('QDRANT_API_KEY') || undefined,
        });
        this.logger.log('Qdrant client initialized');
      } catch (error) {
        this.logger.warn(`Failed to initialize Qdrant client: ${error.message}`);
        this.qdrantClient = null;
      }
    } else {
      this.logger.warn('QDRANT_HOST not set, vector search disabled');
    }
  }

  async getDocuments(tenantId: string, query: QueryKnowledgeDocumentDto) {
    const {
      page = 1,
      limit = 20,
      search,
      category,
      status,
      type,
      agentId,
      sortBy = 'createdAt',
      sortOrder = 'desc',
    } = query;
    const skip = (page - 1) * limit;

    const where: any = { tenantId };
    if (category) where.category = category;
    if (status) where.status = status;
    if (type) where.type = type;
    if (agentId) where.agentId = agentId;
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { category: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [documents, total] = await Promise.all([
      this.prisma.knowledgeDocument.findMany({
        where,
        skip,
        take: limit,
        orderBy: { [sortBy]: sortOrder },
        select: {
          id: true,
          title: true,
          description: true,
          category: true,
          tags: true,
          type: true,
          status: true,
          fileName: true,
          fileSize: true,
          agentId: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      this.prisma.knowledgeDocument.count({ where }),
    ]);

    return {
      data: documents,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async getById(id: string, tenantId: string) {
    const document = await this.prisma.knowledgeDocument.findFirst({
      where: { id, tenantId },
    });
    if (!document) throw new NotFoundException(`Document ${id} not found`);
    return document;
  }

  async uploadDocument(tenantId: string, file: Express.Multer.File, metadata: CreateKnowledgeDocumentDto) {
    const ext = path.extname(file.originalname).toLowerCase().replace('.', '') || 'other';

    const document = await this.prisma.knowledgeDocument.create({
      data: {
        tenantId,
        title: metadata.title,
        description: metadata.description || undefined,
        category: metadata.category,
        tags: metadata.tags || undefined,
        type: ext,
        status: 'PENDING',
        fileName: file.originalname,
        fileSize: file.size,
        mimeType: file.mimetype,
        filePath: file.path || undefined,
        agentId: metadata.agentId || undefined,
        metadata: metadata.metadata || undefined,
      },
    });

    this.logger.log(`Document ${document.id} uploaded for tenant ${tenantId}`);
    return document;
  }

  async processDocument(documentId: string) {
    const document = await this.prisma.knowledgeDocument.findUnique({
      where: { id: documentId },
    });
    if (!document) throw new NotFoundException(`Document ${documentId} not found`);

    await this.prisma.knowledgeDocument.update({
      where: { id: documentId },
      data: { status: 'PROCESSING' },
    });

    try {
      let textContent = '';

      if (document.filePath && fs.existsSync(document.filePath)) {
        const buffer = fs.readFileSync(document.filePath);
        textContent = buffer.toString('utf-8');
      }

      if (!textContent && document.id) {
        textContent = document.description || document.title || '';
      }

      const chunks = this.chunkText(textContent, 1000, 200);

      if (this.openaiApiKey && chunks.length > 0) {
        const embeddings = await this.generateEmbeddings(chunks);

        if (this.qdrantClient) {
          const collectionName = `tenant_${document.tenantId}`;
          await this.ensureCollection(collectionName);

          const points = embeddings.map((embedding, index) => ({
            id: this.hashToUuid(`${documentId}_chunk_${index}`),
            vector: embedding,
            payload: {
              documentId: document.id,
              tenantId: document.tenantId,
              chunkIndex: index,
              content: chunks[index],
              title: document.title,
              category: document.category,
            },
          }));

          await this.qdrantClient.upsert(collectionName, { points });
        }

        for (let i = 0; i < chunks.length; i++) {
          await this.prisma.knowledgeEmbedding.create({
            data: {
              documentId: document.id,
              tenantId: document.tenantId,
              chunkIndex: i,
              content: chunks[i],
              embedding: JSON.stringify(embeddings[i]),
            },
          });
        }
      }

      await this.prisma.knowledgeDocument.update({
        where: { id: documentId },
        data: { status: 'INDEXED' },
      });

      this.logger.log(`Document ${documentId} processed: ${chunks.length} chunks`);
      return { documentId, chunks: chunks.length, status: 'INDEXED' };
    } catch (error) {
      this.logger.error(`Failed to process document ${documentId}: ${error.message}`);

      await this.prisma.knowledgeDocument.update({
        where: { id: documentId },
        data: { status: 'FAILED' },
      });

      throw new BadRequestException(`Document processing failed: ${error.message}`);
    }
  }

  async search(tenantId: string, query: string, limit: number = 5, agentId?: string) {
    if (this.qdrantClient && this.openaiApiKey) {
      try {
        return await this.vectorSearch(tenantId, query, limit, agentId);
      } catch (error) {
        this.logger.warn(`Vector search failed, falling back to text search: ${error.message}`);
      }
    }

    return this.textSearch(tenantId, query, limit, agentId);
  }

  private async vectorSearch(tenantId: string, query: string, limit: number, agentId?: string) {
    const queryEmbedding = await this.generateEmbeddings([query]);
    if (!queryEmbedding || queryEmbedding.length === 0) {
      return this.textSearch(tenantId, query, limit, agentId);
    }

    const collectionName = `tenant_${tenantId}`;

    try {
      const filter: any = {
        must: [{ key: 'tenantId', match: { value: tenantId } }],
      };
      if (agentId) {
        filter.must.push({ key: 'agentId', match: { value: agentId } });
      }

      const results = await this.qdrantClient.search(collectionName, {
        vector: queryEmbedding[0],
        limit,
        filter,
        with_payload: true,
      });

      return {
        data: results.map((r: any) => ({
          id: r.id,
          score: r.score,
          content: r.payload?.content || '',
          documentId: r.payload?.documentId,
          title: r.payload?.title || '',
          category: r.payload?.category || '',
        })),
        method: 'vector',
      };
    } catch {
      return this.textSearch(tenantId, query, limit, agentId);
    }
  }

  private async textSearch(tenantId: string, query: string, limit: number, agentId?: string) {
    const where: any = {
      tenantId,
      OR: [
        { content: { contains: query, mode: 'insensitive' } },
        { document: { title: { contains: query, mode: 'insensitive' } } },
        { document: { description: { contains: query, mode: 'insensitive' } } },
      ],
    };
    if (agentId) where.document = { ...where.document, agentId };

    const results = await this.prisma.knowledgeEmbedding.findMany({
      where,
      take: limit,
      include: {
        document: {
          select: { id: true, title: true, category: true },
        },
      },
    });

    return {
      data: results.map((r: any) => ({
        id: r.id,
        score: null,
        content: r.content,
        documentId: r.documentId,
        title: r.document?.title || '',
        category: r.document?.category || '',
      })),
      method: 'text',
    };
  }

  async update(id: string, tenantId: string, data: UpdateKnowledgeDocumentDto) {
    const existing = await this.getById(id, tenantId);

    const updateData: any = {};
    if (data.title !== undefined) updateData.title = data.title;
    if (data.description !== undefined) updateData.description = data.description || null;
    if (data.category !== undefined) updateData.category = data.category;
    if (data.tags !== undefined) updateData.tags = data.tags || null;
    if (data.agentId !== undefined) updateData.agentId = data.agentId || null;
    if (data.metadata !== undefined) updateData.metadata = data.metadata || null;

    return this.prisma.knowledgeDocument.update({
      where: { id },
      data: updateData,
    });
  }

  async delete(id: string, tenantId: string) {
    const existing = await this.getById(id, tenantId);

    if (this.qdrantClient) {
      try {
        const collectionName = `tenant_${tenantId}`;
        const embeddings = await this.prisma.knowledgeEmbedding.findMany({
          where: { documentId: id },
          select: { id: true },
        });

        if (embeddings.length > 0) {
          const pointIds = embeddings.map((e) => e.id);
          await this.qdrantClient.delete(collectionName, { points: pointIds });
        }
      } catch (error) {
        this.logger.warn(`Failed to delete from Qdrant: ${error.message}`);
      }
    }

    await this.prisma.knowledgeEmbedding.deleteMany({ where: { documentId: id } });
    await this.prisma.knowledgeDocument.delete({ where: { id } });

    if (existing.filePath && fs.existsSync(existing.filePath)) {
      try {
        fs.unlinkSync(existing.filePath);
      } catch (error) {
        this.logger.warn(`Failed to delete file: ${error.message}`);
      }
    }

    this.logger.log(`Document ${id} deleted`);
    return { deleted: true };
  }

  async reindexDocument(documentId: string) {
    const document = await this.prisma.knowledgeDocument.findUnique({
      where: { id: documentId },
    });
    if (!document) throw new NotFoundException(`Document ${documentId} not found`);

    if (this.qdrantClient) {
      try {
        const collectionName = `tenant_${document.tenantId}`;
        const embeddings = await this.prisma.knowledgeEmbedding.findMany({
          where: { documentId },
          select: { id: true },
        });

        if (embeddings.length > 0) {
          const pointIds = embeddings.map((e) => e.id);
          await this.qdrantClient.delete(collectionName, { points: pointIds });
        }
      } catch (error) {
        this.logger.warn(`Failed to clear old embeddings: ${error.message}`);
      }
    }

    await this.prisma.knowledgeEmbedding.deleteMany({ where: { documentId } });

    return this.processDocument(documentId);
  }

  private chunkText(text: string, chunkSize: number, overlap: number): string[] {
    if (!text || text.trim().length === 0) return [];

    const chunks: string[] = [];
    let start = 0;

    while (start < text.length) {
      const end = Math.min(start + chunkSize, text.length);
      const chunk = text.slice(start, end).trim();
      if (chunk.length > 0) {
        chunks.push(chunk);
      }
      start += chunkSize - overlap;
    }

    return chunks;
  }

  private async generateEmbeddings(texts: string[]): Promise<number[][]> {
    if (!this.openaiApiKey) return [];

    const axios = (await import('axios')).default;

    try {
      const response = await axios.post(
        'https://api.openai.com/v1/embeddings',
        {
          model: 'text-embedding-3-small',
          input: texts,
        },
        {
          headers: {
            Authorization: `Bearer ${this.openaiApiKey}`,
            'Content-Type': 'application/json',
          },
        },
      );

      return response.data.data.map((item: any) => item.embedding);
    } catch (error) {
      this.logger.error(`Failed to generate embeddings: ${error.message}`);
      throw error;
    }
  }

  private async ensureCollection(collectionName: string) {
    try {
      const collections = await this.qdrantClient.getCollections();
      const exists = collections.collections?.some(
        (c: any) => c.name === collectionName,
      );

      if (!exists) {
        await this.qdrantClient.createCollection(collectionName, {
          vectors: {
            size: 1536,
            distance: 'Cosine',
          },
        });
        this.logger.log(`Created Qdrant collection: ${collectionName}`);
      }
    } catch (error) {
      this.logger.error(`Failed to ensure collection: ${error.message}`);
      throw error;
    }
  }

  private hashToUuid(input: string): string {
    let hash = 0;
    for (let i = 0; i < input.length; i++) {
      const char = input.charCodeAt(i);
      hash = ((hash << 5) - hash + char) | 0;
    }
    const hex = Math.abs(hash).toString(16).padStart(8, '0');
    return `${hex}-0000-4000-8000-${hex}${hex.slice(0, 4)}`.slice(0, 36);
  }
}

import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/database/prisma.service';
import { EmbeddingService } from './services/embedding.service';
import { VectorService } from './services/vector.service';
import { DocumentProcessorService } from './services/document-processor.service';
import { v4 as uuidv4 } from 'uuid';

export interface DocumentMetadata {
  title?: string;
  description?: string;
  category?: string;
  tags?: string[];
  mimeType?: string;
  fileName?: string;
}

export interface SearchFilters {
  category?: string;
  tags?: string[];
  mimeType?: string;
  createdAt?: { start?: Date; end?: Date };
}

export interface SearchQuery {
  tenantId: string;
  query: string;
  limit?: number;
  agentId?: string;
  filters?: SearchFilters;
}

@Injectable()
export class KnowledgeService {
  private readonly logger = new Logger(KnowledgeService.name);
  private readonly collectionPrefix: string;
  private readonly bucketName: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddingService: EmbeddingService,
    private readonly vectorService: VectorService,
    private readonly documentProcessor: DocumentProcessorService,
    private readonly config: ConfigService,
  ) {
    this.collectionPrefix = this.config.get('QDRANT_COLLECTION_PREFIX', 'knowledge_');
    this.bucketName = this.config.get('MINIO_BUCKET', 'knowledge-documents');
  }

  private getCollectionName(tenantId: string): string {
    return `${this.collectionPrefix}${tenantId}`;
  }

  async uploadDocument(
    tenantId: string,
    file: Express.Multer.File,
    metadata: DocumentMetadata,
  ) {
    this.logger.log(`Uploading document for tenant: ${tenantId}`);

    const documentId = uuidv4();
    const fileKey = `${tenantId}/${documentId}/${file.originalname}`;

    const document = await this.prisma.document.create({
      data: {
        id: documentId,
        tenantId,
        title: metadata.title || file.originalname,
        description: metadata.description || null,
        category: metadata.category || null,
        tags: metadata.tags || [],
        mimeType: file.mimetype,
        fileName: file.originalname,
        fileSize: file.size,
        fileKey,
        status: 'PENDING',
        chunkCount: 0,
        metadata: {
          originalName: file.originalname,
          encoding: file.encoding,
          ...metadata,
        },
      },
    });

    this.logger.log(`Document created: ${documentId}, processing...`);

    // Process asynchronously
    this.processDocument(documentId).catch((error) => {
      this.logger.error(`Failed to process document ${documentId}:`, error);
    });

    return document;
  }

  async processDocument(documentId: string) {
    this.logger.log(`Processing document: ${documentId}`);

    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
    });

    if (!document) {
      throw new NotFoundException(`Document ${documentId} not found`);
    }

    await this.prisma.document.update({
      where: { id: documentId },
      data: { status: 'PROCESSING' },
    });

    try {
      // Extract text from document
      const extractionResult = await this.documentProcessor.extractText(
        document.fileKey,
        document.mimeType,
      );

      // Chunk the text
      const chunks = this.documentProcessor.chunkText(extractionResult.text, {
        chunkSize: parseInt(this.config.get('CHUNK_SIZE', '1000')),
        overlap: parseInt(this.config.get('CHUNK_OVERLAP', '200')),
      });

      // Generate embeddings for all chunks
      const chunkTexts = chunks.map((c) => c.content);
      const embeddings = await this.embeddingService.generateEmbeddings(chunkTexts);

      // Store chunks in database and vectors in Qdrant
      const collectionName = this.getCollectionName(document.tenantId);
      await this.vectorService.ensureCollection(collectionName);

      const chunkRecords = [];
      const vectorUpserts = [];

      for (let i = 0; i < chunks.length; i++) {
        const chunkId = uuidv4();
        const chunk = chunks[i];
        const embedding = embeddings[i];

        chunkRecords.push({
          id: chunkId,
          documentId,
          content: chunk.content,
          startPosition: chunk.startPosition,
          endPosition: chunk.endPosition,
          chunkIndex: i,
          tokenCount: chunk.tokenCount,
          metadata: {
            pageNumber: chunk.pageNumber,
            section: chunk.section,
          },
        });

        vectorUpserts.push(
          this.vectorService.upsert(collectionName, chunkId, embedding, {
            documentId,
            tenantId: document.tenantId,
            chunkIndex: i,
            content: chunk.content,
            category: document.category,
            tags: document.tags,
            title: document.title,
          }),
        );
      }

      // Batch insert chunks
      await this.prisma.documentChunk.createMany({ data: chunkRecords });

      // Batch upsert vectors
      await Promise.all(vectorUpserts);

      // Update document status
      await this.prisma.document.update({
        where: { id: documentId },
        data: {
          status: 'READY',
          chunkCount: chunks.length,
          processedAt: new Date(),
        },
      });

      this.logger.log(`Document ${documentId} processed: ${chunks.length} chunks`);

      return { documentId, chunkCount: chunks.length };
    } catch (error) {
      await this.prisma.document.update({
        where: { id: documentId },
        data: {
          status: 'ERROR',
          metadata: {
            ...(document.metadata as any || {}),
            error: error.message,
          },
        },
      });
      throw error;
    }
  }

  async search(query: SearchQuery) {
    const { tenantId, query: searchQuery, limit = 10, agentId, filters } = query;

    this.logger.log(`Searching for tenant: ${tenantId}, query: ${searchQuery}`);

    // Generate embedding for search query
    const queryEmbedding = await this.embeddingService.generateEmbedding(searchQuery);

    const collectionName = this.getCollectionName(tenantId);

    // Build Qdrant filter
    const qdrantFilter: any = {
      must: [
        { key: 'tenantId', match: { value: tenantId } },
      ],
    };

    if (filters?.category) {
      qdrantFilter.must.push({ key: 'category', match: { value: filters.category } });
    }

    if (filters?.tags?.length) {
      qdrantFilter.must.push({
        key: 'tags',
        match: { any: filters.tags },
      });
    }

    // Search vectors
    const searchResults = await this.vectorService.search(
      collectionName,
      queryEmbedding,
      limit,
      qdrantFilter,
    );

    // Enrich results with document metadata
    const enrichedResults = await Promise.all(
      searchResults.map(async (result) => {
        const document = await this.prisma.document.findUnique({
          where: { id: result.payload.documentId },
          select: {
            id: true,
            title: true,
            category: true,
            tags: true,
            fileName: true,
            mimeType: true,
          },
        });

        return {
          chunkId: result.id,
          score: result.score,
          content: result.payload.content,
          chunkIndex: result.payload.chunkIndex,
          document,
        };
      }),
    );

    return {
      query: searchQuery,
      results: enrichedResults,
      total: enrichedResults.length,
    };
  }

  async getDocuments(
    tenantId: string,
    filters?: SearchFilters & { status?: string; search?: string; page?: number; limit?: number },
  ) {
    const page = filters?.page || 1;
    const limit = filters?.limit || 20;
    const skip = (page - 1) * limit;

    const where: any = { tenantId };

    if (filters?.category) {
      where.category = filters.category;
    }

    if (filters?.tags?.length) {
      where.tags = { hasSome: filters.tags };
    }

    if (filters?.mimeType) {
      where.mimeType = filters.mimeType;
    }

    if (filters?.status) {
      where.status = filters.status;
    }

    if (filters?.search) {
      where.OR = [
        { title: { contains: filters.search, mode: 'insensitive' } },
        { description: { contains: filters.search, mode: 'insensitive' } },
        { fileName: { contains: filters.search, mode: 'insensitive' } },
      ];
    }

    if (filters?.createdAt) {
      where.createdAt = {};
      if (filters.createdAt.start) where.createdAt.gte = filters.createdAt.start;
      if (filters.createdAt.end) where.createdAt.lte = filters.createdAt.end;
    }

    const [documents, total] = await Promise.all([
      this.prisma.document.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.document.count({ where }),
    ]);

    return {
      documents,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getDocumentById(id: string, tenantId: string) {
    const document = await this.prisma.document.findFirst({
      where: { id, tenantId },
      include: {
        chunks: {
          orderBy: { chunkIndex: 'asc' },
        },
      },
    });

    if (!document) {
      throw new NotFoundException(`Document ${id} not found`);
    }

    return document;
  }

  async updateDocument(id: string, tenantId: string, data: Partial<DocumentMetadata>) {
    const existing = await this.prisma.document.findFirst({
      where: { id, tenantId },
    });

    if (!existing) {
      throw new NotFoundException(`Document ${id} not found`);
    }

    const updated = await this.prisma.document.update({
      where: { id },
      data: {
        ...(data.title !== undefined && { title: data.title }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.category !== undefined && { category: data.category }),
        ...(data.tags !== undefined && { tags: data.tags }),
      },
    });

    return updated;
  }

  async deleteDocument(id: string, tenantId: string) {
    const document = await this.prisma.document.findFirst({
      where: { id, tenantId },
    });

    if (!document) {
      throw new NotFoundException(`Document ${id} not found`);
    }

    // Delete vectors from Qdrant
    const collectionName = this.getCollectionName(tenantId);
    const chunks = await this.prisma.documentChunk.findMany({
      where: { documentId: id },
      select: { id: true },
    });

    if (chunks.length > 0) {
      await this.vectorService.delete(
        collectionName,
        chunks.map((c) => c.id),
      );
    }

    // Delete chunks and document from database
    await this.prisma.$transaction([
      this.prisma.documentChunk.deleteMany({ where: { documentId: id } }),
      this.prisma.document.delete({ where: { id } }),
    ]);

    return { deleted: true, documentId: id };
  }

  async getChunks(documentId: string) {
    const chunks = await this.prisma.documentChunk.findMany({
      where: { documentId },
      orderBy: { chunkIndex: 'asc' },
    });

    return chunks;
  }

  async reindexDocument(documentId: string) {
    this.logger.log(`Reindexing document: ${documentId}`);

    const document = await this.prisma.document.findUnique({
      where: { id: documentId },
    });

    if (!document) {
      throw new NotFoundException(`Document ${documentId} not found`);
    }

    // Delete existing vectors
    const collectionName = this.getCollectionName(document.tenantId);
    const existingChunks = await this.prisma.documentChunk.findMany({
      where: { documentId },
      select: { id: true },
    });

    if (existingChunks.length > 0) {
      await this.vectorService.delete(
        collectionName,
        existingChunks.map((c) => c.id),
      );
      await this.prisma.documentChunk.deleteMany({ where: { documentId } });
    }

    // Reprocess
    await this.prisma.document.update({
      where: { id: documentId },
      data: { status: 'PENDING', chunkCount: 0 },
    });

    return this.processDocument(documentId);
  }
}

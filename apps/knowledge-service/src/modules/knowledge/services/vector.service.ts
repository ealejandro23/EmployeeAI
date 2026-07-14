import { Injectable, Logger } from '@nestjs/common';
import { QdrantClient } from '@qdrant/js-client-rest';

@Injectable()
export class VectorService {
  private readonly logger = new Logger(VectorService.name);
  private readonly client: QdrantClient;
  private readonly defaultDimensions: number;

  constructor() {
    const host = process.env.QDRANT_HOST || 'localhost';
    const port = parseInt(process.env.QDRANT_PORT || '6333');

    this.client = new QdrantClient({ host, port });
    this.defaultDimensions = parseInt(process.env.QDRANT_DIMENSIONS || '1536');

    this.logger.log(`Qdrant client initialized: ${host}:${port}`);
  }

  async ensureCollection(collectionName: string, dimensions?: number) {
    try {
      const collections = await this.client.getCollections();
      const exists = collections.collections.some((c) => c.name === collectionName);

      if (!exists) {
        await this.client.createCollection(collectionName, {
          vectors: {
            size: dimensions || this.defaultDimensions,
            distance: 'Cosine',
          },
        });

        // Create payload index for tenant filtering
        await this.client.createPayloadIndex(collectionName, {
          field_name: 'tenantId',
          field_schema: 'keyword',
        });

        // Create payload index for category filtering
        await this.client.createPayloadIndex(collectionName, {
          field_name: 'category',
          field_schema: 'keyword',
        });

        this.logger.log(`Created Qdrant collection: ${collectionName}`);
      }
    } catch (error) {
      this.logger.error(`Failed to ensure collection ${collectionName}:`, error);
      throw error;
    }
  }

  async upsert(
    collectionName: string,
    id: string,
    vector: number[],
    payload: Record<string, any>,
  ) {
    try {
      await this.client.upsert(collectionName, {
        points: [
          {
            id,
            vector,
            payload,
          },
        ],
      });
    } catch (error) {
      this.logger.error(`Failed to upsert point ${id}:`, error);
      throw error;
    }
  }

  async upsertBatch(
    collectionName: string,
    points: Array<{ id: string; vector: number[]; payload: Record<string, any> }>,
  ) {
    try {
      await this.client.upsert(collectionName, {
        points,
      });
    } catch (error) {
      this.logger.error(`Failed to batch upsert ${points.length} points:`, error);
      throw error;
    }
  }

  async search(
    collectionName: string,
    vector: number[],
    limit: number,
    filter?: any,
  ) {
    try {
      const results = await this.client.search(collectionName, {
        vector,
        limit,
        filter,
        with_payload: true,
      });

      return results;
    } catch (error) {
      this.logger.error(`Failed to search collection ${collectionName}:`, error);
      throw error;
    }
  }

  async delete(collectionName: string, ids: string[]) {
    try {
      if (ids.length === 0) return;

      await this.client.delete(collectionName, {
        points: ids,
      });
    } catch (error) {
      this.logger.error(`Failed to delete points from ${collectionName}:`, error);
      throw error;
    }
  }

  async deleteByFilter(collectionName: string, filter: any) {
    try {
      await this.client.delete(collectionName, {
        filter,
      });
    } catch (error) {
      this.logger.error(`Failed to delete by filter from ${collectionName}:`, error);
      throw error;
    }
  }

  async getCollectionInfo(collectionName: string) {
    try {
      return await this.client.getCollection(collectionName);
    } catch (error) {
      this.logger.error(`Failed to get collection info:`, error);
      throw error;
    }
  }

  async scroll(
    collectionName: string,
    filter?: any,
    limit: number = 100,
    offset?: string,
  ) {
    try {
      return await this.client.scroll(collectionName, {
        filter,
        limit,
        offset,
        with_payload: true,
      });
    } catch (error) {
      this.logger.error(`Failed to scroll collection:`, error);
      throw error;
    }
  }
}

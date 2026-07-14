import { Injectable, Logger } from '@nestjs/common';
import OpenAI from 'openai';

@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);
  private readonly openai: OpenAI;
  private readonly model: string;

  constructor() {
    this.openai = new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    });
    this.model = process.env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small';
  }

  async generateEmbedding(text: string): Promise<number[]> {
    const truncated = text.substring(0, 8000);

    const response = await this.openai.embeddings.create({
      model: this.model,
      input: truncated,
    });

    return response.data[0].embedding;
  }

  async generateEmbeddings(texts: string[]): Promise<number[][]> {
    const truncated = texts.map((t) => t.substring(0, 8000));

    const batchSize = 100;
    const allEmbeddings: number[][] = [];

    for (let i = 0; i < truncated.length; i += batchSize) {
      const batch = truncated.slice(i, i + batchSize);

      const response = await this.openai.embeddings.create({
        model: this.model,
        input: batch,
      });

      const sorted = response.data.sort((a, b) => a.index - b.index);
      allEmbeddings.push(...sorted.map((item) => item.embedding));

      // Rate limit protection
      if (i + batchSize < truncated.length) {
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
    }

    return allEmbeddings;
  }

  getDimensions(): number {
    return this.model === 'text-embedding-3-large' ? 3072 : 1536;
  }
}

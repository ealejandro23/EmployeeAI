import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

export interface ExtractionResult {
  text: string;
  metadata?: Record<string, any>;
}

export interface TextChunk {
  content: string;
  startPosition: number;
  endPosition: number;
  tokenCount: number;
  pageNumber?: number;
  section?: string;
}

export interface ChunkingOptions {
  chunkSize?: number;
  overlap?: number;
}

@Injectable()
export class DocumentProcessorService {
  private readonly logger = new Logger(DocumentProcessorService.name);

  async extractText(fileKey: string, mimeType: string): Promise<ExtractionResult> {
    this.logger.log(`Extracting text from: ${fileKey} (${mimeType})`);

    try {
      switch (mimeType) {
        case 'application/pdf':
          return this.extractPdf(fileKey);
        case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
          return this.extractDocx(fileKey);
        case 'text/plain':
        case 'text/markdown':
        case 'text/csv':
          return this.extractPlainText(fileKey);
        case 'application/json':
          return this.extractJson(fileKey);
        default:
          throw new BadRequestException(`Unsupported file type: ${mimeType}`);
      }
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      this.logger.error(`Failed to extract text:`, error);
      throw new BadRequestException(`Failed to extract text from document: ${error.message}`);
    }
  }

  private async extractPdf(filePath: string): Promise<ExtractionResult> {
    const pdfParse = (await import('pdf-parse')).default;
    const buffer = fs.readFileSync(filePath);
    const data = await pdfParse(buffer);

    return {
      text: data.text,
      metadata: {
        pages: data.numpages,
        info: data.info,
      },
    };
  }

  private async extractDocx(filePath: string): Promise<ExtractionResult> {
    const mammoth = await import('mammoth');
    const buffer = fs.readFileSync(filePath);
    const result = await mammoth.extractRawText({ buffer });

    if (result.messages.length > 0) {
      this.logger.warn(`DOCX extraction warnings: ${JSON.stringify(result.messages)}`);
    }

    return {
      text: result.value,
    };
  }

  private async extractPlainText(filePath: string): Promise<ExtractionResult> {
    const text = fs.readFileSync(filePath, 'utf-8');
    return { text };
  }

  private async extractJson(filePath: string): Promise<ExtractionResult> {
    const raw = fs.readFileSync(filePath, 'utf-8');
    try {
      const parsed = JSON.parse(raw);
      const text = typeof parsed === 'string' ? parsed : JSON.stringify(parsed, null, 2);
      return { text, metadata: { format: 'json' } };
    } catch {
      return { text: raw };
    }
  }

  chunkText(text: string, options?: ChunkingOptions): TextChunk[] {
    const chunkSize = options?.chunkSize || 1000;
    const overlap = options?.overlap || 200;

    if (!text || text.trim().length === 0) {
      return [];
    }

    // Normalize whitespace
    const normalizedText = text.replace(/\r\n/g, '\n').replace(/\t/g, ' ').replace(/ {3,}/g, '  ');

    // Split by paragraphs first
    const paragraphs = normalizedText.split(/\n{2,}/);
    const chunks: TextChunk[] = [];
    let currentChunk = '';
    let currentPosition = 0;

    for (const paragraph of paragraphs) {
      const trimmedParagraph = paragraph.trim();
      if (!trimmedParagraph) continue;

      if ((currentChunk + '\n\n' + trimmedParagraph).length > chunkSize && currentChunk.length > 0) {
        chunks.push(this.createChunk(currentChunk, currentPosition));

        // Calculate overlap
        const overlapText = currentChunk.slice(-overlap);
        currentPosition += currentChunk.length - overlapText.length;
        currentChunk = overlapText + '\n\n' + trimmedParagraph;
      } else {
        if (currentChunk.length > 0) {
          currentChunk += '\n\n' + trimmedParagraph;
        } else {
          currentChunk = trimmedParagraph;
        }
      }
    }

    // Don't forget the last chunk
    if (currentChunk.trim().length > 0) {
      chunks.push(this.createChunk(currentChunk, currentPosition));
    }

    // Handle case where single paragraphs exceed chunk size
    const finalChunks: TextChunk[] = [];
    for (const chunk of chunks) {
      if (chunk.content.length > chunkSize * 1.5) {
        const subChunks = this.splitLongChunk(chunk, chunkSize, overlap);
        finalChunks.push(...subChunks);
      } else {
        finalChunks.push(chunk);
      }
    }

    this.logger.log(`Created ${finalChunks.length} chunks from ${text.length} characters`);
    return finalChunks;
  }

  private createChunk(content: string, startPosition: number): TextChunk {
    return {
      content: content.trim(),
      startPosition,
      endPosition: startPosition + content.length,
      tokenCount: this.estimateTokenCount(content),
    };
  }

  private splitLongChunk(chunk: TextChunk, chunkSize: number, overlap: number): TextChunk[] {
    const text = chunk.content;
    const result: TextChunk[] = [];
    let start = 0;

    while (start < text.length) {
      let end = Math.min(start + chunkSize, text.length);

      // Try to break at sentence or word boundary
      if (end < text.length) {
        const sentenceEnd = text.lastIndexOf('.', end);
        const newlineEnd = text.lastIndexOf('\n', end);
        const bestEnd = Math.max(sentenceEnd, newlineEnd);

        if (bestEnd > start + chunkSize * 0.5) {
          end = bestEnd + 1;
        }
      }

      const content = text.slice(start, end).trim();
      if (content.length > 0) {
        result.push({
          ...chunk,
          content,
          startPosition: chunk.startPosition + start,
          endPosition: chunk.startPosition + end,
          tokenCount: this.estimateTokenCount(content),
        });
      }

      start = end - overlap;
      if (start >= text.length) break;
    }

    return result;
  }

  private estimateTokenCount(text: string): number {
    // Rough estimate: ~4 chars per token for English
    return Math.ceil(text.length / 4);
  }
}

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { KnowledgeController } from './knowledge.controller';
import { KnowledgeService } from './knowledge.service';
import { EmbeddingService } from './services/embedding.service';
import { VectorService } from './services/vector.service';
import { DocumentProcessorService } from './services/document-processor.service';

@Module({
  imports: [ConfigModule],
  controllers: [KnowledgeController],
  providers: [
    KnowledgeService,
    EmbeddingService,
    VectorService,
    DocumentProcessorService,
  ],
  exports: [KnowledgeService],
})
export class KnowledgeModule {}

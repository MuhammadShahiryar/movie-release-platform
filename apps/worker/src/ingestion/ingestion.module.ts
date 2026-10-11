import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ProvidersModule } from '../providers/providers.module';
import { TmdbIngestionService } from './tmdb-ingestion.service';
import { TmdbSampleService } from './tmdb-sample.service';

@Module({
  imports: [DatabaseModule, ProvidersModule],
  providers: [TmdbIngestionService, TmdbSampleService],
  exports: [TmdbIngestionService, TmdbSampleService],
})
export class IngestionModule {}

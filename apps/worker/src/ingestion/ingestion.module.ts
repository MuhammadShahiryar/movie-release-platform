import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ProvidersModule } from '../providers/providers.module';
import { CatalogRefreshService } from './catalog-refresh.service';
import { TmdbIngestionService } from './tmdb-ingestion.service';
import { TmdbSampleService } from './tmdb-sample.service';

@Module({
  imports: [DatabaseModule, ProvidersModule],
  providers: [CatalogRefreshService, TmdbIngestionService, TmdbSampleService],
  exports: [CatalogRefreshService, TmdbIngestionService, TmdbSampleService],
})
export class IngestionModule {}

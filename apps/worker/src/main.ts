import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import type { WorkerEnvironment } from '@movie-platform/config';
import { AlertService } from './alerts/alert.service';
import { AppModule } from './app.module';
import { CatalogRefreshService } from './ingestion/catalog-refresh.service';
import { TmdbIngestionService } from './ingestion/tmdb-ingestion.service';
import { NewsService } from './news/news.service';
import { TmdbSampleService } from './ingestion/tmdb-sample.service';

async function checkNewsAndSendAlerts(app: INestApplicationContext) {
  try {
    await app.get(NewsService).check();
  } catch (error) {
    console.error('News could not be checked and will be retried', error);
    process.exitCode = 1;
  }
  try {
    await app.get(AlertService).sendPending();
  } catch (error) {
    console.error('Alerts could not be sent and will be retried', error);
    process.exitCode = 1;
  }
}

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  app.enableShutdownHooks();
  await app.init();

  const config = app.get(ConfigService<WorkerEnvironment, true>);
  const workerMode = config.get('WORKER_MODE', { infer: true });
  if (workerMode === 'one-shot') {
    const result = await app.get(TmdbIngestionService).ingestWork({
      mediaKind: config.get('INGEST_TMDB_MEDIA_KIND', { infer: true })!,
      externalId: config.get('INGEST_TMDB_EXTERNAL_ID', { infer: true })!,
      idempotencyKey: config.get('INGESTION_IDEMPOTENCY_KEY', {
        infer: true,
      })!,
    });
    console.log(JSON.stringify(result));
    await app.close();
    return;
  }

  if (workerMode === 'refresh') {
    const result = await app
      .get(CatalogRefreshService)
      .refresh(config.get('TMDB_CONCURRENCY', { infer: true }));
    console.log(JSON.stringify(result, null, 2));
    if (result.failed > 0) process.exitCode = 1;
    await checkNewsAndSendAlerts(app);
    await app.close();
    return;
  }

  if (workerMode === 'alerts') {
    await checkNewsAndSendAlerts(app);
    await app.close();
    return;
  }

  if (workerMode === 'sample') {
    const result = await app.get(TmdbSampleService).ingest({
      movies: config.get('TMDB_SAMPLE_MOVIES', { infer: true }),
      tv: config.get('TMDB_SAMPLE_TV', { infer: true }),
      concurrency: config.get('TMDB_CONCURRENCY', { infer: true }),
    });
    console.log(JSON.stringify(result, null, 2));
    await app.close();
  }
}
void bootstrap();

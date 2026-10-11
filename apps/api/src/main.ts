import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import type { ApiEnvironment } from '@movie-platform/config';
import { AppModule } from './app.module';
import { configureApplication } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService<ApiEnvironment, true>);

  configureApplication(app, config);

  await app.listen(config.get('PORT', { infer: true }), '0.0.0.0');
}
void bootstrap();

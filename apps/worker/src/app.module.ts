import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateWorkerEnvironment } from '@movie-platform/config';
import { AppService } from './app.service';
import { IngestionModule } from './ingestion/ingestion.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      envFilePath: ['../../.env', '.env'],
      isGlobal: true,
      cache: true,
      validate: validateWorkerEnvironment,
    }),
    IngestionModule,
  ],
  providers: [AppService],
})
export class AppModule {}

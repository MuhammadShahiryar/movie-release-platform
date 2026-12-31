import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import {
  type ApiEnvironment,
  validateApiEnvironment,
} from '@movie-platform/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { CatalogModule } from './catalog/catalog.module';
import { DatabaseModule } from './database/database.module';
import { FollowsModule } from './follows/follows.module';
import { hasOwnerToken } from './follows/owner-access';
import { SyncModule } from './sync/sync.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      envFilePath: ['../../.env', '.env'],
      isGlobal: true,
      cache: true,
      validate: validateApiEnvironment,
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<ApiEnvironment, true>) => ({
        throttlers: [{ ttl: 60_000, limit: 120 }],
        // Every visitor's page arrives from the website's few addresses, so
        // the per-address limit would block the site itself.
        skipIf: (context) =>
          hasOwnerToken(
            context.switchToHttp().getRequest(),
            config.get('OWNER_API_TOKEN', { infer: true }),
          ),
      }),
    }),
    DatabaseModule,
    CatalogModule,
    FollowsModule,
    SyncModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}

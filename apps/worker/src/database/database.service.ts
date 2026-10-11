import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { WorkerEnvironment } from '@movie-platform/config';
import { createDatabase } from '@movie-platform/db';

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  private readonly connection;

  constructor(config: ConfigService<WorkerEnvironment, true>) {
    this.connection = createDatabase(
      config.get('DATABASE_URL', { infer: true }),
    );
  }

  get db() {
    return this.connection.db;
  }

  async onApplicationShutdown() {
    await this.connection.close();
  }
}

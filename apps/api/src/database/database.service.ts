import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ApiEnvironment } from '@movie-platform/config';
import { createDatabase, sql } from '@movie-platform/db';

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  private readonly connection;

  constructor(config: ConfigService<ApiEnvironment, true>) {
    this.connection = createDatabase(
      config.get('DATABASE_URL', { infer: true }),
    );
  }

  get db() {
    return this.connection.db;
  }

  async ping() {
    await this.connection.db.execute(sql`select 1`);
  }

  async onApplicationShutdown() {
    await this.connection.close();
  }
}

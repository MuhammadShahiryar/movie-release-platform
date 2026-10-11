import { Injectable } from '@nestjs/common';
import { DatabaseService } from './database/database.service';

@Injectable()
export class AppService {
  constructor(private readonly database: DatabaseService) {}

  getApplicationInfo() {
    return {
      name: 'movie-release-platform-api',
      status: 'ok',
    } as const;
  }

  getLiveness() {
    return { status: 'ok' } as const;
  }

  async getReadiness() {
    await this.database.ping();
    return {
      status: 'ok',
      checks: {
        process: 'ok',
        database: 'ok',
      },
    } as const;
  }
}

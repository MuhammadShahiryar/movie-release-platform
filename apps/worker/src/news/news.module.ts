import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { NewsClient } from './news.client';
import { NewsService } from './news.service';

@Module({
  imports: [DatabaseModule],
  providers: [NewsClient, NewsService],
  exports: [NewsService],
})
export class NewsModule {}

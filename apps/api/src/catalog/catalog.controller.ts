import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { CatalogService, type RawCatalogQuery } from './catalog.service';

@Controller('catalog')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=30, stale-while-revalidate=120')
  list(@Query() query: RawCatalogQuery) {
    return this.catalog.list(query);
  }

  @Get('stats')
  @Header('Cache-Control', 'public, max-age=30, stale-while-revalidate=120')
  stats() {
    return this.catalog.stats();
  }

  @Get(':slug')
  @Header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300')
  detail(@Param('slug') slug: string) {
    return this.catalog.detail(slug);
  }
}

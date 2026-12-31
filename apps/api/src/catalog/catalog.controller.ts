import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import type { RawCatalogQuery } from './catalog.query';
import { CatalogService } from './catalog.service';
import { ReleaseService } from './release.service';

@Controller('catalog')
export class CatalogController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly release: ReleaseService,
  ) {}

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

  @Get('releases')
  @Header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300')
  releases(@Query() query: RawCatalogQuery) {
    return this.release.releases(query);
  }

  @Get('date-news')
  @Header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300')
  dateNews(@Query() query: RawCatalogQuery) {
    return this.release.dateNews(query);
  }

  @Get('facets')
  @Header('Cache-Control', 'public, max-age=300, stale-while-revalidate=600')
  facets() {
    return this.release.facets();
  }

  @Get(':slug')
  @Header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300')
  detail(@Param('slug') slug: string) {
    return this.catalog.detail(slug);
  }
}

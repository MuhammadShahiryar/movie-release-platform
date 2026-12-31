import {
  Body,
  type CanActivate,
  Controller,
  Delete,
  Get,
  Header,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ApiEnvironment } from '@movie-platform/config';
import { FollowsService } from './follows.service';

/**
 * Follows belong to one person and have no sign-in yet, so a public deployment
 * must not expose them until the owner can be recognised.
 */
@Injectable()
export class LocalOnlyGuard implements CanActivate {
  constructor(private readonly config: ConfigService<ApiEnvironment, true>) {}

  canActivate() {
    if (this.config.get('NODE_ENV', { infer: true }) === 'production') {
      throw new NotFoundException();
    }
    return true;
  }
}

@Controller('follows')
@UseGuards(LocalOnlyGuard)
export class FollowsController {
  constructor(private readonly follows: FollowsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list() {
    return this.follows.list();
  }

  @Get(':slug')
  @Header('Cache-Control', 'no-store')
  state(@Param('slug') slug: string) {
    return this.follows.state(slug);
  }

  @Put(':slug')
  follow(@Param('slug') slug: string) {
    return this.follows.follow(slug);
  }

  @Put(':slug/date')
  setDate(@Param('slug') slug: string, @Body() body: unknown) {
    return this.follows.setDate(slug, body);
  }

  @Delete(':slug/date')
  clearDates(@Param('slug') slug: string) {
    return this.follows.clearDates(slug);
  }

  @Put(':slug/suggestions/:id')
  approve(@Param('slug') slug: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.follows.approve(slug, id);
  }

  @Delete(':slug/suggestions/:id')
  reject(@Param('slug') slug: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.follows.reject(slug, id);
  }

  @Delete(':slug')
  unfollow(@Param('slug') slug: string) {
    return this.follows.unfollow(slug);
  }
}

import { createHash, timingSafeEqual } from 'node:crypto';
import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ApiEnvironment } from '@movie-platform/config';

interface RequestWithHeaders {
  headers: { authorization?: string };
}

const digest = (value: string) => createHash('sha256').update(value).digest();

/** Whether the request comes from our own website, which holds the secret. */
export function hasOwnerToken(
  request: RequestWithHeaders,
  token: string | undefined,
) {
  return (
    !!token &&
    timingSafeEqual(
      digest(request.headers.authorization ?? ''),
      digest(`Bearer ${token}`),
    )
  );
}

/**
 * Follows belong to one person. The website checks who is signed in and proves
 * itself with OWNER_API_TOKEN. Without that setting, follows work only outside
 * production. Refusals look like a missing page.
 */
@Injectable()
export class OwnerGuard implements CanActivate {
  constructor(private readonly config: ConfigService<ApiEnvironment, true>) {}

  canActivate(context: ExecutionContext) {
    const token = this.config.get('OWNER_API_TOKEN', { infer: true });
    const allowed = token
      ? hasOwnerToken(
          context.switchToHttp().getRequest<RequestWithHeaders>(),
          token,
        )
      : this.config.get('NODE_ENV', { infer: true }) !== 'production';
    if (!allowed) throw new NotFoundException();
    return true;
  }
}

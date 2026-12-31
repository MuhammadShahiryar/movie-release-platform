import { NotFoundException } from '@nestjs/common';
import { OwnerGuard } from './owner-access';

const TOKEN = 'a'.repeat(32);

function attempt(
  settings: { NODE_ENV: string; OWNER_API_TOKEN?: string },
  authorization?: string,
) {
  const guard = new OwnerGuard({
    get: (name: keyof typeof settings) => settings[name],
  } as never);
  return () =>
    guard.canActivate({
      switchToHttp: () => ({
        getRequest: () => ({ headers: { authorization } }),
      }),
    } as never);
}

describe('OwnerGuard', () => {
  it('hides follows on a public deployment without a token', () => {
    const settings = { NODE_ENV: 'production' };
    expect(attempt(settings)).toThrow(NotFoundException);
    expect(attempt(settings, 'Bearer undefined')).toThrow(NotFoundException);
  });

  it('allows follows locally', () => {
    expect(attempt({ NODE_ENV: 'development' })()).toBe(true);
  });

  it.each(['production', 'development'])(
    'requires the token once one is set in %s',
    (NODE_ENV) => {
      const settings = { NODE_ENV, OWNER_API_TOKEN: TOKEN };
      expect(attempt(settings, `Bearer ${TOKEN}`)()).toBe(true);
      expect(attempt(settings)).toThrow(NotFoundException);
      expect(attempt(settings, `Bearer ${TOKEN}b`)).toThrow(NotFoundException);
      expect(attempt(settings, TOKEN)).toThrow(NotFoundException);
    },
  );
});

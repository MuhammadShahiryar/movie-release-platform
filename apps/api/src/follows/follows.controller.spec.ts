import { NotFoundException } from '@nestjs/common';
import { LocalOnlyGuard } from './follows.controller';

const guardFor = (environment: string) =>
  new LocalOnlyGuard({ get: () => environment } as never);

describe('LocalOnlyGuard', () => {
  it('hides follows on a public deployment', () => {
    expect(() => guardFor('production').canActivate()).toThrow(
      NotFoundException,
    );
  });

  it('allows follows locally', () => {
    expect(guardFor('development').canActivate()).toBe(true);
  });
});

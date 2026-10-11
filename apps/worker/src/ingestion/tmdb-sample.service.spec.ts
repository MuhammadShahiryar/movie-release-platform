import { TmdbSampleService } from './tmdb-sample.service';

describe('TmdbSampleService', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('uses a daily idempotency key so completed samples can refresh later', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-10-11T08:00:00Z'));
    const tmdb = {
      verifyAccess: jest.fn().mockResolvedValue(undefined),
      discover: jest.fn().mockResolvedValue({
        externalIds: ['550'],
        page: 1,
        totalPages: 1,
        totalResults: 1,
      }),
    };
    const ingestion = {
      ingestWork: jest.fn().mockResolvedValue({ status: 'SUCCEEDED' }),
    };
    const service = new TmdbSampleService(tmdb as never, ingestion as never);

    await expect(
      service.ingest({ movies: 1, tv: 0, concurrency: 1 }),
    ).resolves.toEqual({
      requested: 1,
      succeeded: 1,
      failed: 0,
      failures: [],
    });
    expect(ingestion.ingestWork).toHaveBeenCalledWith({
      mediaKind: 'movie',
      externalId: '550',
      idempotencyKey: 'tmdb:sample:v2:2026-10-11:movie:550',
    });
  });

  it('rejects unsafe direct-call concurrency before touching dependencies', async () => {
    const tmdb = { verifyAccess: jest.fn() };
    const service = new TmdbSampleService(tmdb as never, {} as never);

    await expect(
      service.ingest({ movies: 1, tv: 0, concurrency: 0 }),
    ).rejects.toThrow('concurrency');
    expect(tmdb.verifyAccess).not.toHaveBeenCalled();
  });
});

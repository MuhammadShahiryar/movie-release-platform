import { TmdbClient } from './tmdb.client';

function clientWithCredentials() {
  return new TmdbClient({
    get: jest.fn((key: string) =>
      key === 'TMDB_BEARER_TOKEN' ? 'test-token' : undefined,
    ),
  } as never);
}

describe('TmdbClient', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('retries a rate-limited request and honors a zero Retry-After', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        new Response('{}', {
          status: 429,
          headers: { 'retry-after': '0' },
        }),
      )
      .mockResolvedValueOnce(
        new Response('{}', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );

    await expect(
      clientWithCredentials().verifyAccess(),
    ).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual(
      expect.objectContaining({ Authorization: 'Bearer test-token' }),
    );
  });

  it('does not retry a permanent authorization failure', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response('{}', { status: 401 }));

    await expect(clientWithCredentials().verifyAccess()).rejects.toThrow(
      'HTTP 401',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects unsafe external IDs before issuing a request', async () => {
    const fetchMock = jest.spyOn(global, 'fetch');

    await expect(
      clientWithCredentials().fetchWork('movie', '0'),
    ).rejects.toThrow('positive integer');
    await expect(
      clientWithCredentials().fetchWork('movie', '../550'),
    ).rejects.toThrow('positive integer');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

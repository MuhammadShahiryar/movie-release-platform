import { parseAnnouncedDate } from './announced-date';

const now = new Date('2026-12-31T12:00:00Z');

describe('announced dates', () => {
  it.each([
    [{ year: 2027 }, '2027-01-01', 'YEAR'],
    [{ year: 2026 }, '2026-01-01', 'YEAR'],
    [{ year: 2027, month: 3 }, '2027-03-01', 'MONTH'],
    [{ year: 2026, month: 12 }, '2026-12-01', 'MONTH'],
    [{ year: 2027, month: 3, day: 11 }, '2027-03-11', 'DAY'],
  ])('accepts %j', (body, date, precision) => {
    expect(parseAnnouncedDate(body, now)).toEqual({
      date,
      precision,
      seasonNumber: null,
    });
  });

  it.each([
    [{ year: 2027, month: 2, day: 30 }, 'does not exist'],
    [{ year: 2027, day: 3 }, 'month as well'],
    [{ year: 2026, month: 11 }, 'not passed'],
    [{ year: '2027' }, 'valid'],
    [null, 'valid'],
  ])('rejects %j', (body, message) => {
    expect(() => parseAnnouncedDate(body, now)).toThrow(message);
  });
});

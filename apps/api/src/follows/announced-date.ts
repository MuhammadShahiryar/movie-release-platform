import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

const bodySchema = z.object({
  year: z.number().int().min(2000).max(2100),
  month: z.number().int().min(1).max(12).nullish(),
  day: z.number().int().min(1).max(31).nullish(),
  seasonNumber: z.number().int().min(1).max(200).nullish(),
});

/** Turns "2027", "March 2027" or a full date into a stored period. */
export function parseAnnouncedDate(body: unknown, now = new Date()) {
  const result = bodySchema.safeParse(body);
  if (!result.success) {
    throw new BadRequestException('Enter a valid year, month and day');
  }
  const { year, month, day, seasonNumber } = result.data;
  if (day && !month) {
    throw new BadRequestException('Choose a month as well as a day');
  }
  const start = new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1));
  if (day && start.getUTCDate() !== day) {
    throw new BadRequestException('That day does not exist in that month');
  }
  const end = day
    ? start
    : new Date(Date.UTC(month ? year : year + 1, month ?? 0, 0));
  if (end.toISOString().slice(0, 10) < now.toISOString().slice(0, 10)) {
    throw new BadRequestException('Choose a date that has not passed');
  }
  return {
    date: start.toISOString().slice(0, 10),
    precision: day
      ? ('DAY' as const)
      : month
        ? ('MONTH' as const)
        : ('YEAR' as const),
    seasonNumber: seasonNumber ?? null,
  };
}

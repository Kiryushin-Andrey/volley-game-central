import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clubCalendarDate,
  clubWallTimeToUtc,
  generateOccurrenceDates,
  parseTimeOfDay,
} from './rosterSchedule';

describe('generateOccurrenceDates', () => {
  it('expands every matching weekday in the inclusive range', () => {
    // Mondays in June 2026: 1, 8, 15, 22, 29
    assert.deepEqual(
      generateOccurrenceDates({ dayOfWeek: 0, startDate: '2026-06-01', endDate: '2026-06-30' }),
      ['2026-06-01', '2026-06-08', '2026-06-15', '2026-06-22', '2026-06-29'],
    );
  });

  it('includes start and end dates when they match', () => {
    assert.deepEqual(
      generateOccurrenceDates({ dayOfWeek: 2, startDate: '2026-06-03', endDate: '2026-06-17' }),
      ['2026-06-03', '2026-06-10', '2026-06-17'],
    );
  });

  it('removes exception dates', () => {
    assert.deepEqual(
      generateOccurrenceDates({
        dayOfWeek: 0,
        startDate: '2026-06-01',
        endDate: '2026-06-30',
        exceptionDates: ['2026-06-08', '2026-06-22', '2026-06-09'],
      }),
      ['2026-06-01', '2026-06-15', '2026-06-29'],
    );
  });

  it('returns [] when start is after end', () => {
    assert.deepEqual(
      generateOccurrenceDates({ dayOfWeek: 0, startDate: '2026-07-01', endDate: '2026-06-01' }),
      [],
    );
  });

  it('handles ranges spanning months and leap day', () => {
    // Feb 2028 (leap year): 26th is Saturday (dayOfWeek 5), 29th is Tuesday (1).
    assert.deepEqual(
      generateOccurrenceDates({ dayOfWeek: 5, startDate: '2028-02-25', endDate: '2028-03-03' }),
      ['2028-02-26'],
    );
    // Fridays: 25 Feb and 3 Mar.
    assert.deepEqual(
      generateOccurrenceDates({ dayOfWeek: 4, startDate: '2028-02-25', endDate: '2028-03-03' }),
      ['2028-02-25', '2028-03-03'],
    );
    assert.deepEqual(
      generateOccurrenceDates({ dayOfWeek: 1, startDate: '2028-02-29', endDate: '2028-02-29' }),
      ['2028-02-29'],
    );
  });

  it('throws on invalid weekday or date', () => {
    assert.throws(() => generateOccurrenceDates({ dayOfWeek: 7, startDate: '2026-06-01', endDate: '2026-06-30' }), RangeError);
    assert.throws(() => generateOccurrenceDates({ dayOfWeek: 0, startDate: '2026-02-30', endDate: '2026-06-30' }), RangeError);
    assert.throws(() => generateOccurrenceDates({ dayOfWeek: 0, startDate: '01/06/2026', endDate: '2026-06-30' }), RangeError);
  });
});

describe('parseTimeOfDay', () => {
  it('accepts HH:mm', () => {
    assert.deepEqual(parseTimeOfDay('20:00'), { hour: 20, minute: 0 });
    assert.deepEqual(parseTimeOfDay('00:15'), { hour: 0, minute: 15 });
  });

  it('rejects bad values', () => {
    assert.throws(() => parseTimeOfDay('24:00'), RangeError);
    assert.throws(() => parseTimeOfDay('8:00'), RangeError);
    assert.throws(() => parseTimeOfDay('20:60'), RangeError);
  });
});

describe('clubWallTimeToUtc', () => {
  it('applies CET (UTC+1) in winter', () => {
    assert.equal(clubWallTimeToUtc('2026-01-15', '20:00').toISOString(), '2026-01-15T19:00:00.000Z');
  });

  it('applies CEST (UTC+2) in summer', () => {
    assert.equal(clubWallTimeToUtc('2026-06-15', '20:00').toISOString(), '2026-06-15T18:00:00.000Z');
  });

  it('keeps minutes', () => {
    assert.equal(clubWallTimeToUtc('2026-06-15', '19:45').toISOString(), '2026-06-15T17:45:00.000Z');
  });
});

describe('clubCalendarDate', () => {
  it('maps a UTC instant to the club-timezone calendar date', () => {
    // 23:30 UTC in June is 01:30 next day in Amsterdam.
    assert.equal(clubCalendarDate(new Date('2026-06-08T23:30:00Z')), '2026-06-09');
    assert.equal(clubCalendarDate(new Date('2026-06-08T18:00:00Z')), '2026-06-08');
    // Winter: 23:30 UTC is 00:30 next day (UTC+1).
    assert.equal(clubCalendarDate(new Date('2026-01-08T23:30:00Z')), '2026-01-09');
  });
});

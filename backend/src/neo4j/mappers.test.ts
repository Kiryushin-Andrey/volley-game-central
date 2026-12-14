import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import neo4j, { DateTime } from 'neo4j-driver';
import { booleanField, dateOrNullField, fromDate, int, numberField, numberOrNullField, recordMapper, stringField, toDate, toNumber, toPlain } from './mappers';

// Pure tests: no database. Round trips through a real Neo4j are in the course lesson (learn/lessons/step-04).
describe('neo4j mappers', () => {
  it('int() makes an Integer, and refuses fractions and unsafe integers', () => {
    assert.ok(neo4j.isInt(int(7)));
    assert.equal(int(7).toNumber(), 7);
    assert.throws(() => int(1.5), RangeError);
    assert.throws(() => int(2 ** 53), RangeError);
  });

  it('toNumber() converts safe Integers and passes numbers and null through', () => {
    assert.equal(toNumber(neo4j.int(42)), 42);
    assert.equal(toNumber(neo4j.int(-(2 ** 53 - 1))), -(2 ** 53 - 1));
    assert.equal(toNumber(1.5), 1.5);
    assert.equal(toNumber(null), null);
    assert.equal(toNumber(undefined), null);
  });

  it('toNumber() refuses an integer beyond 2^53 - 1 instead of rounding it', () => {
    const big = neo4j.int('9007199254740993'); // 2^53 + 1
    assert.equal(big.toNumber(), 9007199254740992, 'the driver itself rounds silently');
    assert.throws(() => toNumber(big), RangeError);
  });

  it('fromDate() stores UTC with milliseconds, and toDate() reads back the same instant', () => {
    const d = new Date('2026-11-20T19:30:00.123Z');
    const dt = fromDate(d)!;
    assert.equal(dt.timeZoneOffsetSeconds, 0);
    assert.equal(dt.nanosecond, 123_000_000);
    assert.equal(dt.toString(), '2026-11-20T19:30:00.123000000Z');
    assert.equal(toDate(dt)!.getTime(), d.getTime());
    assert.equal(fromDate(null), null);
    assert.throws(() => fromDate(new Date('not a date')), /invalid Date/);
    assert.equal(toDate(null), null);
  });

  it('toPlain() converts nested records', () => {
    const at = new DateTime(2026, 11, 20, 19, 30, 0, 0, 0);
    const plain = toPlain({ id: neo4j.int(7), names: ['Anna', 'Bram'], at, nested: { count: neo4j.int(3), none: null } });
    assert.deepEqual(plain, { id: 7, names: ['Anna', 'Bram'], at: new Date('2026-11-20T19:30:00Z'), nested: { count: 3, none: null } });
  });

  it('recordMapper() reads a typed record: parsers run per field, extras are dropped, missing required fields throw', () => {
    const readUser = recordMapper({ id: numberField, name: stringField, blockedById: numberOrNullField, isAdmin: booleanField(false), at: dateOrNullField });
    const at = new DateTime(2026, 11, 20, 19, 30, 0, 0, 0);
    const row = readUser({ id: neo4j.int(7), name: 'Anna', blockedById: null, isAdmin: null, at, extra: 'ignored' });
    assert.deepEqual(row, { id: 7, name: 'Anna', blockedById: null, isAdmin: false, at: new Date('2026-11-20T19:30:00Z') });
    assert.throws(() => readUser({ name: 'Anna' }), TypeError, 'a missing required field is an error, not null');
    assert.throws(() => readUser(null), TypeError, 'not a map at all');
  });
});

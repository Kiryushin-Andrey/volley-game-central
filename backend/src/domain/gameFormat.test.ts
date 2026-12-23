import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isPositionsGame,
  parseGameFormat,
} from './gameFormat';

describe('format helpers', () => {
  it('isPositionsGame is true only for positions', () => {
    assert.equal(isPositionsGame('positions'), true);
    assert.equal(isPositionsGame('recreational'), false);
  });
});

describe('parseGameFormat', () => {
  it('accepts valid formats', () => {
    assert.equal(parseGameFormat('recreational'), 'recreational');
    assert.equal(parseGameFormat('positions'), 'positions');
  });

  it('rejects invalid values', () => {
    assert.equal(parseGameFormat('invalid'), null);
    assert.equal(parseGameFormat(true), null);
  });
});

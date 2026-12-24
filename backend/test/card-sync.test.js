import test from 'node:test';
import assert from 'node:assert/strict';
import { cardListPayload } from '../src/card-sync.js';

test('card list skips locked cards and UIDs the reader cannot produce', () => {
  assert.equal(cardListPayload([
    { uid: '3A AB 26 35', locked: false },
    { uid: 'FA 12 ED 9E', locked: true },
    { uid: 'DEMO-001', locked: false },
    { uid: '04 A1 B2 C3 D4 E5 F6', locked: false }
  ]), '{"cards":["3A AB 26 35","04 A1 B2 C3 D4 E5 F6"]}');
});

test('card list is capped at 20 cards and can be empty', () => {
  const rows = Array.from({ length: 25 }, (_, i) => ({ uid: `AA BB CC ${String(i).padStart(2, '0')}`, locked: false }));
  assert.equal(JSON.parse(cardListPayload(rows)).cards.length, 20);
  assert.equal(cardListPayload([]), '{"cards":[]}');
});

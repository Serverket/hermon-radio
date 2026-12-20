import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseBibleCitationToSelection } from './bibleRefLookup.js';

const bibleIndex = JSON.parse(
  fs.readFileSync(new URL('../data/biblia/index.json', import.meta.url), 'utf8')
);

test('parseBibleCitationToSelection maps every single one of the 66 RVR1960 books cleanly', () => {
  assert.equal(bibleIndex.length, 66);
  for (const entry of bibleIndex) {
    const sel = parseBibleCitationToSelection(`${entry.shortTitle} 1:1`);
    assert.deepEqual(
      sel,
      { book: entry.key, chapter: 1, verse: 1 },
      `Failed to map ${entry.shortTitle} -> ${entry.key}`
    );
  }
});

test('parseBibleCitationToSelection resolves ranges, chapter-only, numbered books, and aliases', () => {
  assert.deepEqual(parseBibleCitationToSelection('Juan 3:16'), { book: 'juan', chapter: 3, verse: 16 });
  assert.deepEqual(parseBibleCitationToSelection('Salmos 23:1-4'), { book: 'salmos', chapter: 23, verse: 1 });
  assert.deepEqual(parseBibleCitationToSelection('Salmos 23'), { book: 'salmos', chapter: 23, verse: 1 });
  assert.deepEqual(parseBibleCitationToSelection('1 Corintios 13:4-8'), {
    book: '1_corintios',
    chapter: 13,
    verse: 4,
  });
  assert.deepEqual(parseBibleCitationToSelection('3 Juan 1:2'), { book: '3_juan', chapter: 1, verse: 2 });
  assert.deepEqual(parseBibleCitationToSelection('Cantar de los Cantares 2:1'), {
    book: 'cantares',
    chapter: 2,
    verse: 1,
  });
  assert.deepEqual(parseBibleCitationToSelection('Hechos de los Apóstoles 1:8'), {
    book: 'hechos',
    chapter: 1,
    verse: 8,
  });
});

test('parseBibleCitationToSelection returns null on empty or invalid citations', () => {
  assert.equal(parseBibleCitationToSelection(''), null);
  assert.equal(parseBibleCitationToSelection('Libro Inventado 3:16'), null);
  assert.equal(parseBibleCitationToSelection('Solo texto sin números'), null);
});

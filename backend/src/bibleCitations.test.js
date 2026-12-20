import test from 'node:test';
import assert from 'node:assert/strict';
import { extractBibleReferences, extractBibleCitationsDetailed } from './bibleCitations.js';

test('parses standard written forms, ranges, dots, commas, and abbreviations', () => {
  assert.deepEqual(extractBibleReferences('Leamos Juan 3:16 y Salmos 23:1-4'), ['Juan 3:16', 'Salmos 23:1-4']);
  assert.deepEqual(extractBibleReferences('En Rom. 8:28 y 1 Cor. 13:4-7 y Apoc. 21:4'), [
    'Romanos 8:28',
    '1 Corintios 13:4-7',
    'Apocalipsis 21:4',
  ]);
  assert.deepEqual(extractBibleReferences('Mateo 5.3-10 y Filipenses 4, 6-7'), [
    'Mateo 5:3-10',
    'Filipenses 4:6-7',
  ]);
});

test('parses explicit chapter and verse phrasing with all range conventions', () => {
  assert.deepEqual(
    extractBibleReferences('Abrimos el libro de Génesis, capítulo 1, versículo 1.'),
    ['Génesis 1:1']
  );
  assert.deepEqual(
    extractBibleReferences('En Romanos capítulo 8, versículos del 1 al 3.'),
    ['Romanos 8:1-3']
  );
  assert.deepEqual(
    extractBibleReferences('Efesios capítulo 6, versículos del 10-18.'),
    ['Efesios 6:10-18']
  );
  assert.deepEqual(
    extractBibleReferences('Mateo, en su capítulo 5, desde el versículo 3 hasta el 12.'),
    ['Mateo 5:3-12']
  );
  assert.deepEqual(
    extractBibleReferences('Isaías 40, verso 31 y Proverbios 3, versos 5 y 6.'),
    ['Isaías 40:31', 'Proverbios 3:5-6']
  );
  assert.deepEqual(
    extractBibleReferences('Juan capítulo 14, versículo 1 en adelante.'),
    ['Juan 14:1']
  );
  assert.deepEqual(
    extractBibleReferences('En el capítulo 8 de Romanos, versículos del 1 al 3, y en el capítulo tres de Juan, versículo dieciséis.'),
    ['Romanos 8:1-3', 'Juan 3:16']
  );
  assert.deepEqual(
    extractBibleReferences('En el capítulo 13 de primera de Corintios, versículos del 4 al 7, y en Deut. 6:4-5 y Prov. 3:5-6.'),
    ['1 Corintios 13:4-7', 'Deuteronomio 6:4-5', 'Proverbios 3:5-6']
  );
  assert.deepEqual(
    extractBibleReferences('Génesis capítulo 1, del 1 al 3 y Salmos 23 del 1 al 6.'),
    ['Génesis 1:1-3', 'Salmos 23:1-6']
  );
});

test('parses spoken Spanish numbers (cardinals & ordinals up to 176)', () => {
  assert.deepEqual(
    extractBibleReferences('Juan capítulo tres versículo dieciséis'),
    ['Juan 3:16']
  );
  assert.deepEqual(
    extractBibleReferences('Salmo ciento diecinueve, versículo ciento cinco'),
    ['Salmos 119:105']
  );
  assert.deepEqual(
    extractBibleReferences('Romanos ocho veintiocho y Salmos veintitrés del uno al cuatro'),
    ['Romanos 8:28', 'Salmos 23:1-4']
  );
  assert.deepEqual(
    extractBibleReferences('Génesis capítulo primero, versículo primero'),
    ['Génesis 1:1']
  );
  assert.deepEqual(
    extractBibleReferences('Salmo ciento diecinueve versículo ciento setenta y seis'),
    ['Salmos 119:176']
  );
});

test('parses spoken numbered book prefixes and gospel/epistle introductions', () => {
  assert.deepEqual(
    extractBibleReferences('Primera carta a los Corintios capítulo 13, versículos del 4 al 8'),
    ['1 Corintios 13:4-8']
  );
  assert.deepEqual(
    extractBibleReferences('Segunda de Timoteo 1, versículo 7 y 1ra de Juan 4:8'),
    ['2 Timoteo 1:7', '1 Juan 4:8']
  );
  assert.deepEqual(
    extractBibleReferences('Evangelio según San Juan 14:6 y Hechos de los Apóstoles 1:8'),
    ['Juan 14:6', 'Hechos 1:8']
  );
  assert.deepEqual(
    extractBibleReferences('Segundo libro de Crónicas capítulo 7, versículo 14'),
    ['2 Crónicas 7:14']
  );
  assert.deepEqual(
    extractBibleReferences('Tercera de Juan versículo 2 y Judas versículos del 24 al 25'),
    ['3 Juan 1:2', 'Judas 1:24-25']
  );
});

test('parses consecutive and non-consecutive verse lists', () => {
  assert.deepEqual(
    extractBibleReferences('Juan 3:16, 17 y 18'),
    ['Juan 3:16-18']
  );
  assert.deepEqual(
    extractBibleReferences('Romanos 8:1, 28 y 38'),
    ['Romanos 8:1', 'Romanos 8:28', 'Romanos 8:38']
  );
});

test('tracks intra-segment and cross-chunk anaphoric verse/chapter follow-ups', () => {
  const chunk1 = extractBibleCitationsDetailed(
    'Hoy estudiamos Romanos capítulo 8, versículo 1. Luego miren el versículo 28.'
  );
  assert.deepEqual(chunk1.references, ['Romanos 8:1', 'Romanos 8:28']);
  assert.deepEqual(chunk1.context, { bookName: 'Romanos', chapter: 8 });

  // Next 20-second audio chunk continues talking about the same passage!
  const chunk2 = extractBibleCitationsDetailed(
    'Y también leamos los versículos del 31 al 39, y pasemos luego al capítulo 9, versículo 3.',
    chunk1.context
  );
  assert.deepEqual(chunk2.references, ['Romanos 8:31-39', 'Romanos 9:3']);
  assert.deepEqual(chunk2.context, { bookName: 'Romanos', chapter: 9 });
});

test('rejects invalid chapters and everyday non-Bible phrases (zero false positives)', () => {
  // Juan only has 21 chapters
  assert.deepEqual(extractBibleReferences('Juan 25:3'), []);
  // Everyday speech mentioning names + durations/counts
  assert.deepEqual(extractBibleReferences('El hermano Juan tiene 3 años sirviendo y Pedro vino 2 veces'), []);
  // Short words that look like abbreviations without punctuation
  assert.deepEqual(extractBibleReferences('Esta es la promesa de Dios en 2 semanas'), []);
});

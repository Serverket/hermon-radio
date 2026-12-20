import test from 'node:test';
import assert from 'node:assert/strict';
import { seedProgramasDocument, validateProgramasDocument, flattenProgramas, withAbsoluteAssets, currentProgram } from './programas.js';

test('seed schedule exposes 21 programs and 36 weekly slots', () => {
  const doc = seedProgramasDocument();
  assert.equal(doc.programs.length, 21);
  assert.equal(flattenProgramas(doc).length, 36);
});

test('validator rejects duplicate program ids', () => {
  const doc = seedProgramasDocument();
  doc.programs[1].id = doc.programs[0].id;
  assert.throws(() => validateProgramasDocument(doc), /Duplicate program id/);
});

test('asset serializer makes relative covers absolute without rewriting external URLs', () => {
  const doc = seedProgramasDocument();
  const out = withAbsoluteAssets(doc, 'https://www.radiohermonfm.com/');
  assert.equal(out.programs[0].image, 'https://www.radiohermonfm.com/programs/regular/DesayunoEspiritual.webp');
});

test('current program uses the America/Caracas schedule', () => {
  const doc = seedProgramasDocument();
  const mondaySixAmCaracas = new Date('2026-11-30T10:30:00.000Z');
  assert.equal(currentProgram(doc, mondaySixAmCaracas)?.programId, 'desayuno-espiritual');
  const sundayElevenAmCaracas = new Date('2026-12-20T15:15:00.000Z');
  assert.equal(currentProgram(doc, sundayElevenAmCaracas)?.programId, 'sermon-pastoral');
});

test('validator and flattener preserve optional instagram field and seed has Twin Tongues spelled cleanly', () => {
  const doc = seedProgramasDocument();
  const alfa = doc.programs.find((p) => p.id === 'alfa-y-omega');
  assert.ok(alfa);
  assert.match(alfa.description, /Academia Twin Tongues/);
  assert.doesNotMatch(JSON.stringify(doc), /Twin Tonges/);
  assert.match(alfa.description, /@longyu\.shop/);

  alfa.instagram = '@alfayomega.fm';
  const validated = validateProgramasDocument(doc);
  const flatAlfa = flattenProgramas(validated).find((slot) => slot.programId === 'alfa-y-omega');
  assert.equal(flatAlfa?.instagram, '@alfayomega.fm');
});

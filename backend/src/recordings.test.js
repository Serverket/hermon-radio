import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fsp from 'node:fs/promises';
import { seedProgramasDocument } from './programas.js';
import {
  buildRecordingDefaults,
  normalizeTags,
  sanitizeDownloadFilename,
  normalizeStreamId,
  buildAudioFfmpegArgs,
  buildVideoFfmpegArgs,
  buildStudioSyncedFfmpegArgs,
  buildStudioAudioOnlyFfmpegArgs,
  createSignedToken,
  verifySignedToken,
  RecordingManager,
} from './recordings.js';

test('buildRecordingDefaults auto-detects active program in America/Caracas schedule', () => {
  const doc = seedProgramasDocument();
  // Monday 15:15 VET (19:15 UTC) => El Clamor de Mi Pueblo (15:00-16:00 daily)
  const mondayAfternoon = new Date('2026-12-21T19:15:00Z');
  const defaults = buildRecordingDefaults(doc, mondayAfternoon);
  assert.equal(defaults.programId, 'el-clamor-de-mi-pueblo');
  assert.equal(defaults.programName, 'El Clamor de Mi Pueblo');
  assert.equal(defaults.autoDetected, true);
  assert.match(defaults.title, /^El Clamor de Mi Pueblo · 21 dic 2026$/);
  assert.deepEqual(defaults.tags, ['El Clamor de Mi Pueblo']);
});

test('buildRecordingDefaults falls back cleanly outside scheduled slots and respects manual overrides', () => {
  const doc = seedProgramasDocument();
  // Sunday 10:15 VET (14:15 UTC) => unscheduled
  const sundayBeforeSermon = new Date('2026-12-20T14:15:00Z');
  const fallback = buildRecordingDefaults(doc, sundayBeforeSermon);
  assert.equal(fallback.programId, '');
  assert.equal(fallback.autoDetected, false);
  assert.match(fallback.title, /^Transmisión Especial · 20 dic 2026 \(10:15\)$/);
  assert.deepEqual(fallback.tags, ['Especial']);

  // Sunday 11:15 VET (15:15 UTC) => auto-detects Sermón Pastoral
  const sundaySermon = new Date('2026-12-20T15:15:00Z');
  const sermonAuto = buildRecordingDefaults(doc, sundaySermon);
  assert.equal(sermonAuto.programId, 'sermon-pastoral');
  assert.equal(sermonAuto.conductor, 'Pastor Nelgar Rondón');
  assert.equal(sermonAuto.autoDetected, true);

  const custom = buildRecordingDefaults(doc, sundayBeforeSermon, {
    title: 'Sermón Dominical - Fe en tiempos difíciles',
    conductor: 'Pastor Principal',
    tags: 'Sermón, Domingo, sermón, Fe',
    notes: 'Salmos 23 y Juan 14',
  });
  assert.equal(custom.title, 'Sermón Dominical - Fe en tiempos difíciles');
  assert.equal(custom.conductor, 'Pastor Principal');
  assert.deepEqual(custom.tags, ['Sermón', 'Domingo', 'Fe']);
  assert.equal(custom.notes, 'Salmos 23 y Juan 14');
});

test('normalizeTags deduplicates case-insensitively and caps cleanly', () => {
  assert.deepEqual(normalizeTags('  Sermón , Especial, sermón ,  , Jóvenes '), ['Sermón', 'Especial', 'Jóvenes']);
  assert.deepEqual(normalizeTags(['A', 'a', 'B']), ['A', 'B']);
});

test('sanitizeDownloadFilename produces clean ASCII filenames with Caracas date', () => {
  const fn = sanitizeDownloadFilename('El Clamor de Mi Pueblo · 20 dic', '2026-12-20T19:00:00Z', '.mp4');
  assert.equal(fn, '2026-12-20_El-Clamor-de-Mi-Pueblo-20-dic.mp4');
  assert.equal(normalizeStreamId('radiohermon_live; rm -rf /'), 'radiohermon_liverm-rf');
});

test('buildAudioFfmpegArgs and buildVideoFfmpegArgs enforce compressed H.264/AAC matroska capture', () => {
  const aArgs = buildAudioFfmpegArgs('https://example.com/stream', '/tmp/a.mka');
  assert.ok(aArgs.includes('aac'));
  assert.ok(aArgs.includes('64k'));
  assert.ok(aArgs.includes('matroska'));

  const vArgs = buildVideoFfmpegArgs('rtsp://127.0.0.1:8554/radiohermon_live', '/tmp/v.mkv');
  assert.ok(vArgs.includes('libx264'));
  assert.ok(vArgs.includes('28'));
  assert.ok(vArgs.includes('tcp'));
  assert.ok(vArgs.includes('matroska'));
  assert.ok(vArgs.includes('-an'));

  const sAvArgs = buildStudioSyncedFfmpegArgs('rtsp://127.0.0.1:8554/radiohermon_estudio', '/tmp/sav.mkv');
  assert.ok(sAvArgs.includes('libx264'));
  assert.ok(sAvArgs.includes('aac'));
  assert.ok(sAvArgs.includes('96k'));
  assert.ok(!sAvArgs.includes('-an'));
  assert.ok(sAvArgs.includes('matroska'));

  const sAudioArgs = buildStudioAudioOnlyFfmpegArgs('rtsp://127.0.0.1:8554/radiohermon_estudio', '/tmp/sa.mka');
  assert.ok(sAudioArgs.includes('-vn'));
  assert.ok(sAudioArgs.includes('aac'));
  assert.ok(sAudioArgs.includes('96k'));
  assert.ok(sAudioArgs.includes('matroska'));
});

test('signed tokens validate payload, reject tampering, and reject expired tokens', () => {
  const secret = 'test-secret-key';
  const tok = createSignedToken(secret, { scope: 'download', id: 'rec_123' }, 60);
  const verified = verifySignedToken(secret, tok);
  assert.equal(verified?.id, 'rec_123');
  assert.equal(verified?.scope, 'download');

  assert.equal(verifySignedToken(secret, `${tok}x`), null);
  assert.equal(verifySignedToken('wrong-secret', tok), null);

  const expired = createSignedToken(secret, { scope: 'download', id: 'rec_123' }, -5);
  assert.equal(verifySignedToken(secret, expired), null);
});

test('RecordingManager updates metadata, tags, and deletes recordings safely in memory mode', async () => {
  const tmpRoot = await fsp.mkdtemp(path.join(os.tmpdir(), 'hermon-rec-test-'));
  try {
    const doc = seedProgramasDocument();
    const mgr = new RecordingManager({
      recordingsDir: tmpRoot,
      getProgramas: () => doc,
      whipPublicBase: 'https://hermon-radio.duckdns.org/whip',
      whipIngestKey: 'abc123',
    });
    await mgr.init();
    assert.equal(mgr.getWhipPublishBase(), 'https://hermon-radio.duckdns.org/whip/abc123');

    const fakeFile = path.join(tmpRoot, 'rec_1.m4a');
    await fsp.writeFile(fakeFile, Buffer.alloc(4096, 1));
    await mgr.upsertRecord({
      id: 'rec_1',
      status: 'ready',
      mode: 'audio',
      title: 'Prueba inicial',
      programId: '',
      programName: '',
      programImage: '',
      conductor: '',
      notes: '',
      tags: ['Especial'],
      visibility: 'internal',
      startedAt: '2026-12-20T15:00:00Z',
      endedAt: '2026-12-20T16:00:00Z',
      durationSec: 3600,
      sizeBytes: 4096,
      filename: 'rec_1.m4a',
      mimeType: 'audio/mp4',
      hasVideo: false,
      videoStreamId: '',
      errorMessage: '',
      createdBy: 'dev-1',
      updatedAt: '2026-12-20T16:00:00Z',
    });

    const edited = await mgr.updateRecording('rec_1', {
      title: 'Sermón Pastoral · 20 dic',
      programId: 'alfa-y-omega',
      conductor: 'Pastor Invitado',
      notes: 'Mensaje central',
      tags: ['Sermón', 'Domingo'],
    });
    assert.equal(edited.title, 'Sermón Pastoral · 20 dic');
    assert.equal(edited.programName, 'Alfa y Omega');
    assert.deepEqual(edited.tags, ['Sermón', 'Domingo']);

    assert.equal(mgr.resolveRecordingPath('../etc/passwd'), null);
    assert.equal(mgr.resolveRecordingPath('rec_1.m4a'), fakeFile);

    const stats = await mgr.getStorageStats();
    assert.equal(stats.usedBytes, 4096);
    assert.equal(stats.fileCount, 1);

    await mgr.deleteRecording('rec_1');
    assert.equal(await mgr.getById('rec_1'), null);
    assert.equal(mgr.resolveRecordingPath('rec_1.m4a'), null);
  } finally {
    await fsp.rm(tmpRoot, { recursive: true, force: true });
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { seedProgramasDocument } from './programas.js';
import {
  extractBibleReferences,
  cleanTranscriptChunk,
  isNearDuplicateSegment,
  parseVolumeDetectOutput,
  isSermonScheduleWindow,
  buildSermonFfmpegArgs,
  transcribeChunkWithTogether,
  summarizeSermonWithTogether,
  SermonTranscriptManager,
} from './sermonTranscript.js';

test('extractBibleReferences detects Spanish citations including numbered books and ranges', () => {
  const sample =
    'Abran sus Biblias en Juan 3:16 y también recordemos Salmos 23:1-4, así como 1 Corintios 13:4 y Romanos capítulo 8 versículo 28.';
  const refs = extractBibleReferences(sample);
  assert.deepEqual(refs, ['Juan 3:16', 'Salmos 23:1-4', '1 Corintios 13:4', 'Romanos 8:28']);
});

test('cleanTranscriptChunk strips Spanish Whisper silence hallucinations, punctuation-wrapped spam, prompt-echo, and non-Latin scripts', () => {
  assert.equal(cleanTranscriptChunk('Subtítulos realizados por la comunidad de Amara.org'), '');
  assert.equal(cleanTranscriptChunk('[Música]'), '');
  assert.equal(cleanTranscriptChunk('¡Suscríbete!'), '');
  assert.equal(cleanTranscriptChunk('¡Gracias por ver!'), '');
  assert.equal(cleanTranscriptChunk('amén amén amén amén amén amén'), '');
  assert.equal(cleanTranscriptChunk('"Seguidores de Cristo" en Radio Hermón 95.3 FM. Biblia Reina-Valera 1960 мом.3'), '');
  assert.equal(cleanTranscriptChunk('"Seguidores de Cristo" en Radio Hermón 95.3 FM. Biblia Reina-Valeraiosity'), '');
  assert.equal(cleanTranscriptChunk('Biblia Reina-Valeraiplicity'), '');
  assert.equal(cleanTranscriptChunk('  La paz de Dios sobrepasa todo entendimiento.  '), 'La paz de Dios sobrepasa todo entendimiento.');
});

test('parseVolumeDetectOutput and isNearDuplicateSegment guard against silence and repetitive hallucination loops', () => {
  const parsed = parseVolumeDetectOutput('[Parsed_volumedetect_0] mean_volume: -58.4 dB\nmax_volume: -39.1 dB');
  assert.equal(parsed.meanDb, -58.4);
  assert.equal(parsed.maxDb, -39.1);

  const recent = [{ text: '"Seguidores de Cristo" en Radio Hermón 95.3 FM.' }];
  assert.equal(isNearDuplicateSegment('"Seguidores de Cristo" en Radio Hermón 95.3 FM.', recent), true);
  assert.equal(isNearDuplicateSegment('Seguidores de Cristo en Radio Hermon 95.3 FM', recent), true);
  assert.equal(isNearDuplicateSegment('Abran sus Biblias en el libro de Romanos capítulo 8.', recent), false);
});

test('transcribeChunkWithTogether filters verbose_json segments by avg_logprob and compression_ratio', async () => {
  const out = await transcribeChunkWithTogether({
    apiKey: 'tgp_secret_test',
    audioBuffer: Buffer.from('fake-mp3'),
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        text: '¡Suscríbete! Esto es ruido garbled. La gracia de Dios es suficiente.',
        segments: [
          { id: 0, text: '¡Suscríbete!', avg_logprob: -0.44, compression_ratio: 0.63 },
          { id: 1, text: 'Esto es ruido garbled.', avg_logprob: -1.45, compression_ratio: 1.1 },
          { id: 2, text: 'Loop loop loop loop.', avg_logprob: -0.3, compression_ratio: 2.9 },
          { id: 3, text: 'La gracia de Dios es suficiente.', avg_logprob: -0.25, compression_ratio: 1.2 },
        ],
      }),
    }),
  });
  assert.equal(out, 'La gracia de Dios es suficiente.');
});

test('SermonTranscriptManager suppresses consecutive duplicate hallucination segments in appendSegment', async () => {
  const manager = new SermonTranscriptManager({
    togetherApiKey: 'tgp_test',
    autoSchedule: false,
    summarizeFn: async ({ scriptures }) => ({ summary: '', keyPoints: [], scriptures }),
  });
  await manager.start({ skipCapture: true, now: new Date('2026-12-20T20:00:00.000Z') });
  const s1 = await manager.appendSegment('Los invitamos a continuar en sintonía de nuestra programación.', new Date('2026-12-20T20:01:00.000Z'));
  const s2 = await manager.appendSegment('Los invitamos a continuar en sintonía de nuestra programación.', new Date('2026-12-20T20:01:20.000Z'));
  const s3 = await manager.appendSegment('Ahora leamos Juan 3:16 todos juntos.', new Date('2026-12-20T20:01:40.000Z'));
  assert.ok(s1);
  assert.equal(s2, null);
  assert.ok(s3);
  assert.equal(manager.active.segments.length, 2);
});

test('isSermonScheduleWindow matches Sunday 11:00-12:00 America/Caracas', () => {
  // Sunday 2026-12-20 11:15 Caracas (UTC-4) = 15:15Z
  assert.equal(isSermonScheduleWindow(new Date('2026-12-20T15:15:00.000Z')), true);
  // Sunday 10:59 Caracas = 14:59Z
  assert.equal(isSermonScheduleWindow(new Date('2026-12-20T14:59:00.000Z')), false);
  // Sunday 12:00 Caracas = 16:00Z
  assert.equal(isSermonScheduleWindow(new Date('2026-12-20T16:00:00.000Z')), false);
  // Monday 11:15 Caracas = 15:15Z
  assert.equal(isSermonScheduleWindow(new Date('2026-12-21T15:15:00.000Z')), false);
});

test('buildSermonFfmpegArgs builds lightweight 16kHz mono MP3 segment pipeline', () => {
  const args = buildSermonFfmpegArgs({
    streamUrl: 'https://app0102.sonicpanelradio.com/8840/stream',
    outputPattern: '/tmp/chunk_%05d.mp3',
    chunkSeconds: 20,
  });
  assert.ok(args.includes('-vn'));
  assert.ok(args.includes('16000'));
  assert.ok(args.includes('segment'));
  assert.ok(args.includes('20'));
});

test('SermonTranscriptManager lifecycle streams segments, extracts verses, summarizes, and supports edit/delete', async () => {
  const snapshots = [];
  const manager = new SermonTranscriptManager({
    togetherApiKey: 'test-key',
    autoSchedule: false,
    onChange: (snap) => snapshots.push(snap),
    summarizeFn: async ({ scriptures }) => ({
      summary: 'Mensaje sobre la fe firme en medio de las pruebas.',
      keyPoints: ['Confiar en las promesas de Dios', 'Permanecer en oración constante'],
      scriptures: [...scriptures, 'Hebreos 11:1'],
    }),
  });

  const started = await manager.start({
    title: 'Sermón Pastoral · Fe que vence',
    preacher: 'Pastor Nelgar Rondón',
    skipCapture: true,
    now: new Date('2026-12-20T15:00:00.000Z'),
  });
  assert.equal(started.status, 'live');
  assert.equal(manager.getSnapshot().active?.id, started.id);

  await manager.appendSegment(
    'Buenos días amada iglesia, hoy meditamos en Romanos 8:28 porque sabemos que a los que aman a Dios todas las cosas les ayudan a bien.',
    new Date('2026-12-20T15:01:00.000Z')
  );
  await manager.appendSegment(
    'Y el salmista también nos recuerda en Salmos 23:1 que Jehová es nuestro pastor y nada nos faltará en ningún momento de nuestra vida.',
    new Date('2026-12-20T15:02:00.000Z')
  );

  const liveSnap = manager.getSnapshot();
  assert.equal(liveSnap.active.segments.length, 2);
  assert.deepEqual(liveSnap.active.scriptures, ['Romanos 8:28', 'Salmos 23:1']);

  const finished = await manager.stop({ manual: true });
  assert.equal(finished.status, 'ready');
  assert.equal(finished.summary, 'Mensaje sobre la fe firme en medio de las pruebas.');
  assert.deepEqual(finished.scriptures, ['Romanos 8:28', 'Salmos 23:1', 'Hebreos 11:1']);
  assert.equal(manager.getSnapshot().active, null);
  assert.equal(manager.getSnapshot().latest?.id, finished.id);

  const updated = await manager.updateMetadata(finished.id, { title: 'Fe que permanece' });
  assert.equal(updated.title, 'Fe que permanece');

  await manager.deleteTranscript(finished.id);
  assert.equal(manager.getSnapshot().latest, null);
  assert.ok(snapshots.length >= 4);
  // Security/OPSEC check: snapshot must never leak API key
  assert.equal(JSON.stringify(manager.getSnapshot()).includes('test-key'), false);
});

test('transcribeChunkWithTogether sends Bearer auth, User-Agent, and cleans hallucinations', async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, opts });
    return {
      ok: true,
      status: 200,
      json: async () => ({ text: '  En Juan capítulo 3 versículo 16 vemos el amor de Dios.  ' }),
    };
  };
  const out = await transcribeChunkWithTogether({
    apiKey: 'tgp_secret_test',
    audioBuffer: Buffer.from('fake-mp3-bytes'),
    filename: 'chunk_00001.mp3',
    prompt: 'Sermón pastoral',
    fetchImpl: fakeFetch,
  });
  assert.equal(out, 'En Juan capítulo 3 versículo 16 vemos el amor de Dios.');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.together.xyz/v1/audio/transcriptions');
  assert.equal(calls[0].opts.headers.Authorization, 'Bearer tgp_secret_test');
  assert.match(calls[0].opts.headers['User-Agent'], /RadioHermon/);

  // HTTP error propagates cleanly
  await assert.rejects(
    () =>
      transcribeChunkWithTogether({
        apiKey: 'tgp_secret_test',
        audioBuffer: Buffer.from('x'),
        fetchImpl: async () => ({ ok: false, status: 503, text: async () => 'upstream busy' }),
      }),
    /Together Whisper HTTP 503/
  );
});

test('summarizeSermonWithTogether parses JSON summary (including fenced JSON), disables thinking, and degrades gracefully on HTTP failure', async () => {
  const longText = 'Dios es nuestro amparo y fortaleza en medio de la tribulación. '.repeat(6);
  let sentBody = null;
  const okRes = await summarizeSermonWithTogether({
    apiKey: 'tgp_secret_test',
    fullText: longText,
    scriptures: ['Salmos 46:1'],
    fetchImpl: async (_url, opts) => {
      sentBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [
            {
              message: {
                content:
                  '```json\n' +
                  JSON.stringify({
                    summary: 'Dios es refugio seguro en todo tiempo.',
                    keyPoints: ['Buscar a Dios primero', 'Confiar en Su protección'],
                    scriptures: ['Salmos 46:1', 'Isaías 41:10'],
                  }) +
                  '\n```',
              },
            },
          ],
        }),
      };
    },
  });
  assert.equal(sentBody?.chat_template_kwargs?.enable_thinking, false);
  assert.equal(okRes.summary, 'Dios es refugio seguro en todo tiempo.');
  assert.deepEqual(okRes.keyPoints, ['Buscar a Dios primero', 'Confiar en Su protección']);
  assert.deepEqual(okRes.scriptures, ['Salmos 46:1', 'Isaías 41:10']);

  // Graceful fallback on failure
  const fallback = await summarizeSermonWithTogether({
    apiKey: 'tgp_secret_test',
    fullText: longText,
    scriptures: ['Salmos 46:1'],
    fetchImpl: async () => ({ ok: false, status: 500 }),
  });
  assert.equal(fallback.summary, '');
  assert.deepEqual(fallback.scriptures, ['Salmos 46:1']);
});

test('SermonTranscriptManager auto-scheduler respects Sunday 11:00-12:00 window and manual-stop guard', async () => {
  const manager = new SermonTranscriptManager({
    togetherApiKey: 'tgp_test',
    audioStreamUrl: 'https://example.invalid/stream',
    autoSchedule: true,
    summarizeFn: async ({ scriptures }) => ({ summary: '', keyPoints: [], scriptures }),
  });
  // Stub startCaptureProcess so no real ffmpeg spawns in unit test
  manager.startCaptureProcess = async () => {};

  // Sunday 10:55 VET (14:55Z) -> does not start
  await manager.checkScheduleTick(new Date('2026-12-20T14:55:00Z'));
  assert.equal(manager.active, null);

  // Sunday 11:02 VET (15:02Z) -> auto-starts
  await manager.checkScheduleTick(new Date('2026-12-20T15:02:00Z'));
  assert.ok(manager.active);
  assert.equal(manager.active.autoStarted, true);
  const firstId = manager.active.id;

  // Sunday 11:15 VET -> idempotent (does not restart)
  await manager.checkScheduleTick(new Date('2026-12-20T15:15:00Z'));
  assert.equal(manager.active.id, firstId);

  // Sunday 12:01 VET (16:01Z) -> auto-stops cleanly
  await manager.checkScheduleTick(new Date('2026-12-20T16:01:00Z'));
  assert.equal(manager.active, null);

  // Manual stop during next Sunday 11:10 VET prevents immediate auto-restart same slot
  await manager.checkScheduleTick(new Date('2026-12-27T15:05:00Z'));
  assert.ok(manager.active);
  await manager.stop({ manual: true });
  manager.manuallyStoppedSlotKey = '2026-12-27:sermon-pastoral';
  await manager.checkScheduleTick(new Date('2026-12-27T15:20:00Z'));
  assert.equal(manager.active, null);
});

test('SermonTranscriptManager built-in auto-scheduler handles both Sermón Pastoral and Seguidores de Cristo cleanly', async () => {
  const doc = seedProgramasDocument();
  const manager = new SermonTranscriptManager({
    togetherApiKey: 'tgp_test',
    audioStreamUrl: 'https://example.invalid/stream',
    autoSchedule: true,
    getProgramas: () => doc,
    summarizeFn: async ({ scriptures }) => ({ summary: '', keyPoints: [], scriptures }),
  });
  manager.startCaptureProcess = async () => {};

  // Sunday 11:10 VET (15:10Z) -> Sermón Pastoral with Pastor Nelgar Rondón
  await manager.checkScheduleTick(new Date('2026-12-20T15:10:00Z'));
  assert.equal(manager.active?.programId, 'sermon-pastoral');
  assert.equal(manager.active?.programName, 'Sermón Pastoral');
  assert.equal(manager.active?.preacher, 'Pastor Nelgar Rondón');

  // Sunday 15:10 VET (19:10Z, El Clamor de Mi Pueblo - not in auto list) -> stops cleanly
  await manager.checkScheduleTick(new Date('2026-12-20T19:10:00Z'));
  assert.equal(manager.active, null);

  // Sunday 16:15 VET (20:15Z) -> Seguidores de Cristo (no Pastor Nelgar label!)
  await manager.checkScheduleTick(new Date('2026-12-20T20:15:00Z'));
  assert.equal(manager.active?.programId, 'seguidores-de-cristo');
  assert.equal(manager.active?.programName, 'Seguidores de Cristo');
  assert.equal(manager.active?.preacher, '');

  // Sunday 18:01 VET (22:01Z) -> auto-stops cleanly
  await manager.checkScheduleTick(new Date('2026-12-20T22:01:00Z'));
  assert.equal(manager.active, null);
});

test('SermonTranscriptManager carries Bible context across chunks up to 5 min and expires afterward', async () => {
  const manager = new SermonTranscriptManager({
    togetherApiKey: 'tgp_test',
    autoSchedule: false,
    summarizeFn: async ({ scriptures }) => ({ summary: '', keyPoints: [], scriptures }),
  });
  await manager.start({ skipCapture: true, now: new Date('2026-12-20T15:00:00Z') });

  await manager.appendSegment(
    'Abran en Romanos capítulo 8, versículo 1.',
    new Date('2026-12-20T15:01:00Z')
  );
  // 40 seconds later: anaphoric follow-up inherits Romanos 8
  const seg2 = await manager.appendSegment(
    'Ahora miremos los versículos del 28 al 30.',
    new Date('2026-12-20T15:01:40Z')
  );
  assert.deepEqual(seg2.references, ['Romanos 8:28-30']);

  // 6 minutes later: context expired, bare "versículo 5" must NOT fabricate a stale citation
  const seg3 = await manager.appendSegment(
    'Como mencionaba en el versículo 5 hace un rato.',
    new Date('2026-12-20T15:08:00Z')
  );
  assert.deepEqual(seg3.references, []);
});

test('SermonTranscriptManager automatically reconnects ffmpeg if stream drops and stops retrying cleanly on stop()', async () => {
  const { EventEmitter } = await import('node:events');
  const spawned = [];
  const fakeSpawn = () => {
    const proc = new EventEmitter();
    proc.stderr = new EventEmitter();
    proc.kill = () => {
      proc.emit('exit', 0);
    };
    spawned.push(proc);
    return proc;
  };

  const manager = new SermonTranscriptManager({
    togetherApiKey: 'tgp_test',
    audioStreamUrl: 'https://example.invalid/stream',
    autoSchedule: false,
    reconnectDelayMs: 60,
    spawnImpl: fakeSpawn,
    summarizeFn: async ({ scriptures }) => ({ summary: '', keyPoints: [], scriptures }),
  });

  await manager.start({ programId: 'seguidores-de-cristo', programName: 'Seguidores de Cristo' });
  assert.equal(spawned.length, 1);

  // Simulate SonicPanel momentarily offline -> ffmpeg exits unexpectedly
  spawned[0].emit('exit', 1);
  await new Promise((r) => setTimeout(r, 110));
  assert.equal(spawned.length, 2, 'ffmpeg should auto-reconnect while transcript is live');

  // Stop cancels retries cleanly
  await manager.stop({ manual: true });
  await new Promise((r) => setTimeout(r, 110));
  assert.equal(spawned.length, 2, 'ffmpeg must not respawn after stop()');
});

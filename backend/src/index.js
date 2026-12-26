import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import pkg from 'pg';
import { seedProgramasDocument, validateProgramasDocument, flattenProgramas, withAbsoluteAssets, currentProgram } from './programas.js';
import {
  createDefaultOverlayState,
  hydrateOverlayState,
  extractStateMeta,
  applyOverlayAction,
  applyLegacyPut,
} from './overlayState.js';
import {
  RecordingManager,
  DEFAULT_AUDIO_STREAM_URL,
  DEFAULT_RECORDINGS_QUOTA_GB,
  createSignedToken,
  verifySignedToken,
  sanitizeDownloadFilename,
} from './recordings.js';
import {
  SermonTranscriptManager,
  DEFAULT_WHISPER_MODEL,
  DEFAULT_SUMMARY_MODEL,
  DEFAULT_TOGETHER_BASE,
  DEFAULT_CHUNK_SECONDS,
  DEFAULT_AUTO_TRANSCRIPT_PROGRAM_IDS,
} from './sermonTranscript.js';

const { Pool } = pkg;

const PORT = process.env.PORT || 8080;
const DATABASE_URL = process.env.DATABASE_URL || '';
const ADMIN_USER = process.env.ADMIN_USER || '';
const ADMIN_PASS = process.env.ADMIN_PASS || '';
const CORS_ORIGINS = (process.env.CORS_ORIGINS || '*').split(',').map((s) => s.trim());
const RADIO_PUBLIC_URL = (process.env.RADIO_PUBLIC_URL || 'https://www.radiohermonfm.com').replace(/\/$/, '');
const RECORDINGS_DIR = process.env.RECORDINGS_DIR || '/var/lib/hermon-radio/recordings';
const AUDIO_STREAM_URL = process.env.AUDIO_STREAM_URL || DEFAULT_AUDIO_STREAM_URL;
const MEDIAMTX_RTSP_BASE = process.env.MEDIAMTX_RTSP_BASE || 'rtsp://127.0.0.1:8554';
const MEDIAMTX_API_BASE = process.env.MEDIAMTX_API_BASE || 'http://127.0.0.1:9997';
const WHIP_PUBLIC_BASE = process.env.WHIP_PUBLIC_BASE || '';
const WHIP_INGEST_KEY = process.env.WHIP_INGEST_KEY || '';
const RECORDINGS_QUOTA_GB = Number(process.env.RECORDINGS_QUOTA_GB) || DEFAULT_RECORDINGS_QUOTA_GB;
const TOGETHER_API_KEY = process.env.TOGETHER_API_KEY || '';
const TOGETHER_API_BASE = process.env.TOGETHER_API_BASE || DEFAULT_TOGETHER_BASE;
const SERMON_WHISPER_MODEL = process.env.SERMON_WHISPER_MODEL || DEFAULT_WHISPER_MODEL;
const SERMON_SUMMARY_MODEL = process.env.SERMON_SUMMARY_MODEL || DEFAULT_SUMMARY_MODEL;
const SERMON_CHUNK_SECONDS = Number(process.env.SERMON_CHUNK_SECONDS) || DEFAULT_CHUNK_SECONDS;
const SERMON_TRANSCRIPT_AUTO = process.env.SERMON_TRANSCRIPT_AUTO !== 'false';
const TRANSCRIPT_PROGRAM_IDS = process.env.TRANSCRIPT_PROGRAM_IDS
  ? process.env.TRANSCRIPT_PROGRAM_IDS.split(',').map((s) => s.trim()).filter(Boolean)
  : DEFAULT_AUTO_TRANSCRIPT_PROGRAM_IDS;
const TOKEN_SECRET = crypto
  .createHash('sha256')
  .update(`${ADMIN_USER}:${ADMIN_PASS}:${WHIP_INGEST_KEY || 'hermon-rec-token'}`)
  .digest('hex');

// Postgres pool (optional). If DATABASE_URL is missing, use in-memory state.
let pool = null;
if (DATABASE_URL) {
  pool = new Pool({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false } });
}

const app = express();
app.use(express.json());
app.use(cors({
  origin: (origin, cb) => {
    if (!origin) return cb(null, true);
    if (CORS_ORIGINS.includes('*') || CORS_ORIGINS.includes(origin)) return cb(null, true);
    return cb(new Error('Not allowed by CORS'));
  }, credentials: false
}));

// Basic auth middleware for admin endpoints
function requireAdmin(req, res, next) {
  if (!ADMIN_USER || !ADMIN_PASS) return res.status(500).json({ error: 'Admin credentials not set' });
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Basic ')) return res.status(401).set('WWW-Authenticate', 'Basic').end();
  const [, b64] = auth.split(' ');
  const [u, p] = Buffer.from(b64, 'base64').toString('utf8').split(':');
  if (u === ADMIN_USER && p === ADMIN_PASS) return next();
  return res.status(403).json({ error: 'Forbidden' });
}

// Overlay state in-memory fallback (with multi-device revision, caption layer, and recent sources)
let overlay = createDefaultOverlayState();

async function initDb() {
  if (!pool) return; // in-memory mode
  await pool.query(`CREATE TABLE IF NOT EXISTS overlay_state (
    id INT PRIMARY KEY,
    visible BOOLEAN NOT NULL,
    type TEXT NOT NULL,
    url TEXT NOT NULL,
    position TEXT NOT NULL,
    fit TEXT NOT NULL,
    source TEXT NOT NULL,
    title TEXT NOT NULL,
    text TEXT NOT NULL,
    bg_color TEXT NOT NULL,
    text_color TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    state_meta JSONB
  )`);
  // Migration safety: ensure newer columns exist for existing deployments
  await pool.query("ALTER TABLE overlay_state ADD COLUMN IF NOT EXISTS text TEXT");
  await pool.query("ALTER TABLE overlay_state ADD COLUMN IF NOT EXISTS bg_color TEXT");
  await pool.query("ALTER TABLE overlay_state ADD COLUMN IF NOT EXISTS text_color TEXT");
  await pool.query("ALTER TABLE overlay_state ADD COLUMN IF NOT EXISTS state_meta JSONB");
  const { rowCount } = await pool.query('SELECT 1 FROM overlay_state WHERE id=1');
  if (rowCount === 0) {
    await pool.query(
      'INSERT INTO overlay_state (id, visible, type, url, position, fit, source, title, text, bg_color, text_color, updated_at, state_meta) VALUES (1, $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
      [
        overlay.visible,
        overlay.type,
        overlay.url,
        overlay.position,
        overlay.fit,
        overlay.source,
        overlay.title,
        overlay.text,
        overlay.bgColor,
        overlay.textColor,
        overlay.updated_at,
        extractStateMeta(overlay),
      ]
    );
  } else {
    const { rows } = await pool.query('SELECT * FROM overlay_state WHERE id=1');
    overlay = hydrateOverlayState(rows[0]);
  }
  await initProgramasDb();
  await recordingManager.init();
  await sermonTranscriptManager.init();
}

async function saveOverlay(nextState) {
  if (pool) {
    await pool.query(
      'UPDATE overlay_state SET visible=$1, type=$2, url=$3, position=$4, fit=$5, source=$6, title=$7, text=$8, bg_color=$9, text_color=$10, updated_at=$11, state_meta=$12 WHERE id=1',
      [
        nextState.visible,
        nextState.type,
        nextState.url,
        nextState.position,
        nextState.fit,
        nextState.source,
        nextState.title,
        nextState.text,
        nextState.bgColor,
        nextState.textColor,
        nextState.updated_at,
        extractStateMeta(nextState),
      ]
    );
  }
  overlay = nextState;
  broadcast(overlay);
}

// Program schedule state (canonical document persisted as JSONB when Postgres is configured)
let programas = seedProgramasDocument();
const programaClients = new Set();

function broadcastProgramas() {
  const payload = `data: ${JSON.stringify(withAbsoluteAssets(programas, RADIO_PUBLIC_URL))}\n\n`;
  for (const res of programaClients) {
    try { res.write(payload); } catch { /* drop on error */ }
  }
}

async function initProgramasDb() {
  if (!pool) return;
  await pool.query(`CREATE TABLE IF NOT EXISTS programas_state (
    id INT PRIMARY KEY,
    payload JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
  )`);
  const { rows, rowCount } = await pool.query('SELECT payload FROM programas_state WHERE id=1');
  if (rowCount === 0) {
    await pool.query('INSERT INTO programas_state (id, payload, updated_at) VALUES (1, $1, $2)', [programas, programas.updatedAt]);
  } else {
    programas = validateProgramasDocument(rows[0].payload);
  }
}

async function saveProgramas(input) {
  programas = validateProgramasDocument(input);
  if (pool) {
    await pool.query(`INSERT INTO programas_state (id, payload, updated_at) VALUES (1, $1, $2)
      ON CONFLICT (id) DO UPDATE SET payload=$1, updated_at=$2`, [programas, programas.updatedAt]);
  }
  broadcastProgramas();
}

// SSE clients
const clients = new Set();
const recordingClients = new Set();
const sermonTranscriptClients = new Set();

function broadcastRecordings(snapshot) {
  const payload = `data: ${JSON.stringify(snapshot)}\n\n`;
  for (const res of recordingClients) {
    try { res.write(payload); } catch { /* drop on error */ }
  }
}

function broadcastSermonTranscript(snapshot) {
  const payload = `data: ${JSON.stringify(snapshot)}\n\n`;
  for (const res of sermonTranscriptClients) {
    try { res.write(payload); } catch { /* drop on error */ }
  }
}

// Public listener-visible Built-in Live Program Transcription (Together AI Whisper + LLM Summary)
// Configured from code (`DEFAULT_AUTO_TRANSCRIPT_PROGRAM_IDS`) or `TRANSCRIPT_PROGRAM_IDS` env var.
const sermonTranscriptManager = new SermonTranscriptManager({
  pool,
  audioStreamUrl: AUDIO_STREAM_URL,
  togetherApiKey: TOGETHER_API_KEY,
  togetherApiBase: TOGETHER_API_BASE,
  whisperModel: SERMON_WHISPER_MODEL,
  summaryModel: SERMON_SUMMARY_MODEL,
  chunkSeconds: SERMON_CHUNK_SECONDS,
  autoSchedule: SERMON_TRANSCRIPT_AUTO,
  autoProgramIds: TRANSCRIPT_PROGRAM_IDS,
  getProgramas: () => withAbsoluteAssets(programas, RADIO_PUBLIC_URL),
  onChange: broadcastSermonTranscript,
});

// Internal admin-only compressed program recording manager (MediaMTX WHIP + FFmpeg Icecast)
// NOTE: Public catalog & standalone player are intentionally omitted for now; all endpoints require Admin auth.
const recordingManager = new RecordingManager({
  pool,
  recordingsDir: RECORDINGS_DIR,
  audioStreamUrl: AUDIO_STREAM_URL,
  mediamtxRtspBase: MEDIAMTX_RTSP_BASE,
  mediamtxApiBase: MEDIAMTX_API_BASE,
  whipPublicBase: WHIP_PUBLIC_BASE,
  whipIngestKey: WHIP_INGEST_KEY,
  quotaGb: RECORDINGS_QUOTA_GB,
  getProgramas: () => withAbsoluteAssets(programas, RADIO_PUBLIC_URL),
  onChange: broadcastRecordings,
});

function hasValidAdminHeader(req) {
  if (!ADMIN_USER || !ADMIN_PASS) return false;
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Basic ')) return false;
  const [, b64] = auth.split(' ');
  const decoded = Buffer.from(b64, 'base64').toString('utf8');
  const sepIdx = decoded.indexOf(':');
  if (sepIdx < 0) return false;
  const u = decoded.slice(0, sepIdx);
  const p = decoded.slice(sepIdx + 1);
  return u === ADMIN_USER && p === ADMIN_PASS;
}

function broadcast(data) {
  const payload = `data: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) {
    try { res.write(payload); } catch { /* drop on error */ }
  }
}

// Health check endpoint for UptimeRobot keepalive
// Note: Render free tier has 750 hours/month. Pinging every 5 min uses ~730 hours.
// Consider pinging every 10-14 min to stay safely within quota.
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    clients: clients.size
  });
});

app.get('/programas', (req, res) => {
  res.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=300');
  res.json(withAbsoluteAssets(programas, RADIO_PUBLIC_URL));
});

app.get('/programas/actual', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ actual: currentProgram(withAbsoluteAssets(programas, RADIO_PUBLIC_URL)) });
});

app.get('/programas/stream', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': req.headers.origin || '*',
  });
  res.write(`data: ${JSON.stringify(withAbsoluteAssets(programas, RADIO_PUBLIC_URL))}\n\n`);
  programaClients.add(res);
  req.on('close', () => programaClients.delete(res));
});

app.put('/programas', requireAdmin, async (req, res) => {
  try {
    await saveProgramas(req.body);
    res.json(withAbsoluteAssets(programas, RADIO_PUBLIC_URL));
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get('/overlay/auth-check', requireAdmin, (req, res) => { res.status(204).end(); });

app.get('/overlay', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(overlay);
});

// Serialize overlay mutations so concurrent PC 1 / PC 2 requests never write out of order to Postgres
let overlayWriteQueue = Promise.resolve();

function enqueueOverlayMutation(mutator) {
  const run = overlayWriteQueue.then(async () => {
    const next = mutator(overlay);
    await saveOverlay(next);
    return overlay;
  });
  overlayWriteQueue = run.catch(() => {});
  return run;
}

app.post('/overlay/action', requireAdmin, async (req, res) => {
  const { action, payload, deviceId } = req.body || {};
  try {
    const updated = await enqueueOverlayMutation((current) =>
      applyOverlayAction(current, action, payload, deviceId || req.headers['x-device-id'] || '')
    );
    res.json(updated);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.put('/overlay', requireAdmin, async (req, res) => {
  const actor = req.headers['x-device-id'] || '';
  try {
    const updated = await enqueueOverlayMutation((current) =>
      applyLegacyPut(current, req.body || {}, actor)
    );
    res.json(updated);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get('/overlay/stream', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': req.headers.origin || '*',
  });
  res.write(`data: ${JSON.stringify(overlay)}\n\n`);
  clients.add(res);
  req.on('close', () => {
    clients.delete(res);
  });
});

// =========================================================================
// Internal Admin Recordings API (MediaMTX WHIP + FFmpeg Icecast)
// Strictly private (requireAdmin or short-lived HMAC token issued to Admin)
// =========================================================================

app.get('/recordings', requireAdmin, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    res.json(await recordingManager.getSnapshot());
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/recordings/stream-token', requireAdmin, (req, res) => {
  const token = createSignedToken(TOKEN_SECRET, { scope: 'recordings-stream' }, 12 * 3600);
  res.json({ token });
});

app.get('/recordings/stream', async (req, res) => {
  const tok = verifySignedToken(TOKEN_SECRET, String(req.query.token || ''));
  if (!hasValidAdminHeader(req) && tok?.scope !== 'recordings-stream') {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': req.headers.origin || '*',
  });
  try {
    const snap = await recordingManager.getSnapshot();
    res.write(`data: ${JSON.stringify(snap)}\n\n`);
  } catch {
    // Ignore initial snapshot error
  }
  recordingClients.add(res);
  const keepalive = setInterval(() => {
    try { res.write(': keepalive\n\n'); } catch { /* ignore */ }
  }, 25000);
  req.on('close', () => {
    clearInterval(keepalive);
    recordingClients.delete(res);
  });
});

app.post('/recordings/start', requireAdmin, async (req, res) => {
  const body = req.body || {};
  try {
    const active = await recordingManager.startRecording({
      title: body.title,
      programId: body.programId,
      programName: body.programName,
      conductor: body.conductor,
      notes: body.notes,
      tags: body.tags,
      streamId: body.streamId || 'radiohermon_live',
      audioSource: body.audioSource === 'studio' ? 'studio' : 'radio',
      studioAudioOnly: Boolean(body.studioAudioOnly),
      actor: body.deviceId || req.headers['x-device-id'] || '',
    });
    res.json({ active, snapshot: await recordingManager.getSnapshot() });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post('/recordings/stop', requireAdmin, async (req, res) => {
  try {
    const recording = await recordingManager.stopRecording();
    res.json({ recording, snapshot: await recordingManager.getSnapshot() });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.patch('/recordings/:id', requireAdmin, async (req, res) => {
  try {
    const recording = await recordingManager.updateRecording(req.params.id, req.body || {});
    res.json({ recording, snapshot: await recordingManager.getSnapshot() });
  } catch (error) {
    const status = /no encontrada/i.test(error.message) ? 404 : 400;
    res.status(status).json({ error: error.message });
  }
});

app.post('/recordings/:id/download-token', requireAdmin, async (req, res) => {
  try {
    const rec = await recordingManager.getById(req.params.id);
    if (!rec || rec.status !== 'ready' || !rec.filename) {
      return res.status(404).json({ error: 'Archivo de grabación no disponible' });
    }
    const filePath = recordingManager.resolveRecordingPath(rec.filename);
    if (!filePath) return res.status(404).json({ error: 'Archivo no encontrado en disco' });
    const ext = path.extname(rec.filename) || (rec.hasVideo ? '.mp4' : '.m4a');
    const downloadName = sanitizeDownloadFilename(rec.title, rec.startedAt, ext);
    const token = createSignedToken(TOKEN_SECRET, { scope: 'recording-download', id: rec.id }, 120);
    res.json({
      token,
      downloadName,
      url: `/recordings/${encodeURIComponent(rec.id)}/download?token=${encodeURIComponent(token)}`,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/recordings/:id/download', async (req, res) => {
  const tok = verifySignedToken(TOKEN_SECRET, String(req.query.token || ''));
  const authorized =
    hasValidAdminHeader(req) || (tok?.scope === 'recording-download' && tok?.id === req.params.id);
  if (!authorized) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const rec = await recordingManager.getById(req.params.id);
    if (!rec || !rec.filename) return res.status(404).json({ error: 'Grabación no encontrada' });
    const filePath = recordingManager.resolveRecordingPath(rec.filename);
    if (!filePath) return res.status(404).json({ error: 'Archivo no encontrado en disco' });
    const ext = path.extname(rec.filename) || (rec.hasVideo ? '.mp4' : '.m4a');
    const downloadName = sanitizeDownloadFilename(rec.title, rec.startedAt, ext);
    res.set('Cache-Control', 'no-store');
    res.download(filePath, downloadName);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/recordings/:id', requireAdmin, async (req, res) => {
  try {
    const result = await recordingManager.deleteRecording(req.params.id);
    res.json({ ...result, snapshot: await recordingManager.getSnapshot() });
  } catch (error) {
    const status = /no encontrada/i.test(error.message) ? 404 : 400;
    res.status(status).json({ error: error.message });
  }
});

// =========================================================================
// Public Listener-Visible Live Sermon Pastoral Transcription API (Together AI)
// Read & SSE are public for all listeners; start/stop/edit/delete require Admin
// =========================================================================

app.get('/sermon-transcript', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(sermonTranscriptManager.getSnapshot());
});

app.get('/sermon-transcript/stream', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'Access-Control-Allow-Origin': req.headers.origin || '*',
  });
  res.write(`data: ${JSON.stringify(sermonTranscriptManager.getSnapshot())}\n\n`);
  sermonTranscriptClients.add(res);
  const keepalive = setInterval(() => {
    try { res.write(': keepalive\n\n'); } catch { /* ignore */ }
  }, 25000);
  req.on('close', () => {
    clearInterval(keepalive);
    sermonTranscriptClients.delete(res);
  });
});

app.get('/sermon-transcript/:id', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const item = sermonTranscriptManager.getById(req.params.id);
  if (!item) return res.status(404).json({ error: 'Transcripción no encontrada' });
  return res.json(item);
});

app.post('/sermon-transcript/start', requireAdmin, async (req, res) => {
  const body = req.body || {};
  try {
    const activeProg = currentProgram(withAbsoluteAssets(programas, RADIO_PUBLIC_URL));
    const active = await sermonTranscriptManager.start({
      programId: body.programId || activeProg?.programId,
      programName: body.programName || activeProg?.name,
      title: body.title,
      preacher: body.preacher !== undefined ? body.preacher : activeProg?.conductor,
      autoStarted: false,
    });
    res.json({ active, snapshot: sermonTranscriptManager.getSnapshot() });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post('/sermon-transcript/stop', requireAdmin, async (req, res) => {
  try {
    const sermon = await sermonTranscriptManager.stop({ manual: true });
    res.json({ sermon, snapshot: sermonTranscriptManager.getSnapshot() });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.patch('/sermon-transcript/:id', requireAdmin, async (req, res) => {
  try {
    const sermon = await sermonTranscriptManager.updateMetadata(req.params.id, req.body || {});
    res.json({ sermon, snapshot: sermonTranscriptManager.getSnapshot() });
  } catch (error) {
    const status = /no encontrada/i.test(error.message) ? 404 : 400;
    res.status(status).json({ error: error.message });
  }
});

app.delete('/sermon-transcript/:id', requireAdmin, async (req, res) => {
  try {
    const result = await sermonTranscriptManager.deleteTranscript(req.params.id);
    res.json({ ...result, snapshot: sermonTranscriptManager.getSnapshot() });
  } catch (error) {
    const status = /no encontrada/i.test(error.message) ? 404 : 400;
    res.status(status).json({ error: error.message });
  }
});

initDb().then(async () => {
  if (!pool) {
    await sermonTranscriptManager.init();
  }
  const server = app.listen(PORT, () => {
    console.log(`Backend listening on :${PORT}`);
  });
  const gracefulShutdown = async (signal) => {
    console.log(`[shutdown] received ${signal}, closing services cleanly...`);
    await sermonTranscriptManager.shutdown().catch(() => {});
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.once('SIGINT', () => gracefulShutdown('SIGINT'));
}).catch((e) => {
  console.error('Failed to init DB', e);
  process.exit(1);
});

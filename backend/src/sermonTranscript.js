import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { currentProgram } from './programas.js';

const execFileAsync = promisify(execFile);
import {
  extractBibleReferences,
  extractBibleCitationsDetailed,
} from './bibleCitations.js';

export { extractBibleReferences, extractBibleCitationsDetailed };

export const DEFAULT_WHISPER_MODEL = 'openai/whisper-large-v3';
export const DEFAULT_SUMMARY_MODEL = 'deepseek-ai/DeepSeek-V4.1-Flash';
export const DEFAULT_TOGETHER_BASE = 'https://api.together.xyz/v1';
export const DEFAULT_PREACHER = 'Pastor Nelgar Rondón';
export const DEFAULT_SERMON_PROGRAM_ID = 'sermon-pastoral';
export const DEFAULT_SERMON_PROGRAM_NAME = 'Sermón Pastoral';
export const DEFAULT_AUTO_TRANSCRIPT_PROGRAM_IDS = [
  'sermon-pastoral',
  'seguidores-de-cristo',
];
export const DEFAULT_CHUNK_SECONDS = 20;
export const DEFAULT_MAX_HISTORY = 24;

const CARACAS_TZ = 'America/Caracas';
const DAY_MAP = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

// Non-Latin scripts that never occur in Spanish broadcasts (Cyrillic, CJK, Arabic, Hebrew, Hangul)
const NON_LATIN_SCRIPT_RE = /[\u0400-\u04FF\u0590-\u05FF\u0600-\u06FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/;

// Common Whisper hallucinations on music / silence in Spanish broadcasts
const HALLUCINATION_PATTERNS = [
  /^subt[ií]tulos\s+(realizados|hechos|por|de)/i,
  /amara\.org/i,
  /^gracias por ver/i,
  /^gracias por escuchar/i,
  /^suscr[ií]bete/i,
  /^dale\s+like/i,
  /^no\s+olvides\s+suscribirte/i,
  /^nos vemos en el pr[oó]ximo/i,
  /^\(?m[uú]sica\)?\.?$/i,
  /^\[m[uú]sica\]$/i,
  /^\(?aplausos\)?\.?$/i,
  /^\(?silencio\)?\.?$/i,
  /^\(?risas\)?\.?$/i,
  /^biblia\s+reina[\s-]?valera/i,
  /valerai(?:osity|plicity|lity|tion)/i,
  /^\.+$/,
];

export function cleanTranscriptChunk(rawText = '') {
  const cleaned = String(rawText || '')
    .replace(/\s+/g, ' ')
    .replace(/\[(?:m[uú]sica|aplausos|risas|silencio)\]/gi, '')
    .trim();
  if (!cleaned || cleaned.length < 3) return '';
  if (NON_LATIN_SCRIPT_RE.test(cleaned)) return '';

  // Strip leading/trailing punctuation/quotes so "¡Suscríbete!" or "«Música»" are caught reliably
  const core = cleaned
    .replace(/^[¡¿"'«»()[\].,;:!?\-—–\s]+/, '')
    .replace(/[¡¿"'«»()[\].,;:!?\-—–\s]+$/, '')
    .trim();
  if (!core || core.length < 3) return '';

  for (const re of HALLUCINATION_PATTERNS) {
    if (re.test(cleaned) || re.test(core)) return '';
  }

  // Drop degenerate single/two-word repetition ("amén amén amén amén amén amén")
  const words = core.toLowerCase().split(/\s+/);
  if (words.length >= 6 && new Set(words).size <= 2) return '';

  // Drop repeating short phrase loops within a single chunk (e.g. same 3-word phrase x3+)
  if (words.length >= 9) {
    for (let n = 2; n <= 5; n += 1) {
      const counts = new Map();
      for (let i = 0; i <= words.length - n; i += n) {
        const gram = words.slice(i, i + n).join(' ');
        const next = (counts.get(gram) || 0) + 1;
        counts.set(gram, next);
        if (next >= 3 && next * n >= words.length * 0.6) return '';
      }
    }
  }

  return cleaned;
}

function normalizeForDupCompare(text = '') {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isNearDuplicateSegment(candidateText, recentSegments = []) {
  const candNorm = normalizeForDupCompare(candidateText);
  if (!candNorm) return true;
  const candTokens = new Set(candNorm.split(' ').filter(Boolean));
  const tail = Array.isArray(recentSegments) ? recentSegments.slice(-2) : [];

  for (const seg of tail) {
    const prevNorm = normalizeForDupCompare(typeof seg === 'string' ? seg : seg?.text || '');
    if (!prevNorm) continue;
    if (candNorm === prevNorm) return true;
    const prevTokens = new Set(prevNorm.split(' ').filter(Boolean));
    if (candTokens.size >= 3 && prevTokens.size >= 3) {
      let inter = 0;
      for (const tok of candTokens) {
        if (prevTokens.has(tok)) inter += 1;
      }
      const union = new Set([...candTokens, ...prevTokens]).size;
      if (union > 0 && inter / union >= 0.85) return true;
    }
  }
  return false;
}

export function parseVolumeDetectOutput(stderrText = '') {
  const meanMatch = String(stderrText || '').match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
  const maxMatch = String(stderrText || '').match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
  return {
    meanDb: meanMatch ? Number(meanMatch[1]) : null,
    maxDb: maxMatch ? Number(maxMatch[1]) : null,
  };
}

export async function isAudioChunkSilent(
  filePath,
  { meanThresholdDb = -44, maxThresholdDb = -30, execFileFn = execFileAsync } = {}
) {
  try {
    const { stderr } = await execFileFn(
      'ffmpeg',
      ['-hide_banner', '-nostats', '-i', filePath, '-af', 'volumedetect', '-f', 'null', '-'],
      { timeout: 8000 }
    );
    const { meanDb, maxDb } = parseVolumeDetectOutput(stderr);
    if (meanDb !== null && meanDb < meanThresholdDb) return true;
    if (maxDb !== null && maxDb < maxThresholdDb) return true;
    return false;
  } catch {
    return false;
  }
}

export function getCaracasParts(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: CARACAS_TZ,
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  );
  const hour = Number(parts.hour) % 24;
  const minute = Number(parts.minute);
  return {
    day: DAY_MAP[parts.weekday] ?? 0,
    hour,
    minute,
    minutes: hour * 60 + minute,
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

export function isSermonScheduleWindow(
  date = new Date(),
  { day = 0, startTime = '11:00', durationMin = 60 } = {}
) {
  const parts = getCaracasParts(date);
  if (parts.day !== Number(day)) return false;
  const [sh, sm] = String(startTime || '11:00').split(':').map(Number);
  const start = sh * 60 + (sm || 0);
  const end = start + Math.max(5, Number(durationMin) || 60);
  return parts.minutes >= start && parts.minutes < end;
}

export function formatCaracasSermonTitle(date = new Date(), programName = DEFAULT_SERMON_PROGRAM_NAME) {
  const formatted = new Intl.DateTimeFormat('es-VE', {
    timeZone: CARACAS_TZ,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
  return `${String(programName || DEFAULT_SERMON_PROGRAM_NAME).trim()} · ${formatted}`;
}

export function buildSermonFfmpegArgs({ streamUrl, outputPattern, chunkSeconds = DEFAULT_CHUNK_SECONDS }) {
  return [
    '-nostdin',
    '-hide_banner',
    '-loglevel', 'warning',
    '-reconnect', '1',
    '-reconnect_streamed', '1',
    '-reconnect_delay_max', '5',
    '-i', streamUrl,
    '-vn',
    '-ac', '1',
    '-ar', '16000',
    '-c:a', 'libmp3lame',
    '-b:a', '32k',
    '-f', 'segment',
    '-segment_time', String(Math.max(8, Number(chunkSeconds) || DEFAULT_CHUNK_SECONDS)),
    '-reset_timestamps', '1',
    outputPattern,
  ];
}

export async function transcribeChunkWithTogether({
  apiKey,
  apiBase = DEFAULT_TOGETHER_BASE,
  model = DEFAULT_WHISPER_MODEL,
  audioBuffer,
  filename = 'chunk.mp3',
  prompt = '',
  fetchImpl = fetch,
}) {
  if (!apiKey) throw new Error('TOGETHER_API_KEY no configurada');
  const form = new FormData();
  form.append('file', new Blob([audioBuffer], { type: 'audio/mpeg' }), filename);
  form.append('model', model);
  form.append('language', 'es');
  form.append('response_format', 'verbose_json');
  form.append('temperature', '0');
  if (prompt) form.append('prompt', String(prompt).slice(0, 220));

  const res = await fetchImpl(`${String(apiBase).replace(/\/$/, '')}/audio/transcriptions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'User-Agent': 'RadioHermon-SermonTranscriber/1.0',
    },
    body: form,
    signal: AbortSignal.timeout(45000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Together Whisper HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }
  const data = await res.json();
  if (Array.isArray(data?.segments) && data.segments.length > 0) {
    const accepted = data.segments
      .filter((seg) => {
        if (typeof seg?.avg_logprob === 'number' && seg.avg_logprob < -1.0) return false;
        if (typeof seg?.compression_ratio === 'number' && seg.compression_ratio > 2.4) return false;
        if (typeof seg?.no_speech_prob === 'number' && seg.no_speech_prob > 0.75) return false;
        return Boolean(seg?.text && String(seg.text).trim());
      })
      .map((seg) => cleanTranscriptChunk(seg.text))
      .filter(Boolean);
    return cleanTranscriptChunk(accepted.join(' '));
  }
  return cleanTranscriptChunk(data?.text || '');
}

export async function summarizeSermonWithTogether({
  apiKey,
  apiBase = DEFAULT_TOGETHER_BASE,
  model = DEFAULT_SUMMARY_MODEL,
  programName = DEFAULT_SERMON_PROGRAM_NAME,
  title = DEFAULT_SERMON_PROGRAM_NAME,
  preacher = '',
  fullText = '',
  scriptures = [],
  fetchImpl = fetch,
}) {
  if (!apiKey || !fullText || fullText.trim().length < 120) {
    return { summary: '', keyPoints: [], scriptures };
  }
  const excerpt = fullText.length > 18000 ? `${fullText.slice(0, 14000)}\n...\n${fullText.slice(-3800)}` : fullText;
  const system = [
    'Eres un asistente editorial cristiano evangélico de Radio Hermón 95.3 FM (Iglesia Evangélica Hermón).',
    `Recibirás la transcripción automática en español del programa "${programName || DEFAULT_SERMON_PROGRAM_NAME}".`,
    'Devuelve EXCLUSIVAMENTE un objeto JSON válido con las claves:',
    '- "summary": resumen claro y fiel de 2 a 4 oraciones en español.',
    '- "keyPoints": arreglo de 3 a 5 puntos clave concretos y edificantes (frases cortas).',
    '- "scriptures": arreglo de citas bíblicas mencionadas (ej. ["Juan 3:16", "Salmos 23:1"]).',
    'No inventes doctrinas ni citas que no estén presentes en el texto.',
  ].join(' ');

  const res = await fetchImpl(`${String(apiBase).replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'User-Agent': 'RadioHermon-SermonTranscriber/1.0',
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      max_tokens: 1400,
      chat_template_kwargs: { enable_thinking: false },
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        {
          role: 'user',
          content: `Programa: ${programName || title}\n${preacher ? `Conductor/Predicador: ${preacher}\n` : ''}Citas detectadas: ${scriptures.join(', ') || 'ninguna'}\n\nTranscripción:\n${excerpt}`,
        },
      ],
    }),
    signal: AbortSignal.timeout(45000),
  });

  if (!res.ok) return { summary: '', keyPoints: [], scriptures };
  const payload = await res.json();
  const rawContent = String(payload?.choices?.[0]?.message?.content || '').trim();
  const cleanedJson = rawContent
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const jsonStart = cleanedJson.indexOf('{');
  const jsonEnd = cleanedJson.lastIndexOf('}');
  const candidate = jsonStart >= 0 && jsonEnd > jsonStart ? cleanedJson.slice(jsonStart, jsonEnd + 1) : cleanedJson;
  try {
    const parsed = JSON.parse(candidate);
    const mergedScriptures = Array.from(
      new Set([
        ...scriptures,
        ...(Array.isArray(parsed.scriptures) ? parsed.scriptures.map((s) => String(s).trim()).filter(Boolean) : []),
      ])
    ).slice(0, 24);
    return {
      summary: typeof parsed.summary === 'string' ? parsed.summary.trim().slice(0, 900) : '',
      keyPoints: Array.isArray(parsed.keyPoints)
        ? parsed.keyPoints.map((p) => String(p).trim()).filter(Boolean).slice(0, 6)
        : [],
      scriptures: mergedScriptures,
    };
  } catch {
    return { summary: '', keyPoints: [], scriptures };
  }
}

function hydrateRow(row) {
  if (!row) return null;
  const programId = row.program_id || DEFAULT_SERMON_PROGRAM_ID;
  const inferredName =
    row.program_name ||
    (programId === 'seguidores-de-cristo'
      ? 'Seguidores de Cristo'
      : programId === DEFAULT_SERMON_PROGRAM_ID
        ? DEFAULT_SERMON_PROGRAM_NAME
        : String(row.title || '').split('·')[0].trim() || DEFAULT_SERMON_PROGRAM_NAME);
  return {
    id: row.id,
    programId,
    programName: inferredName,
    title: row.title || inferredName,
    preacher: typeof row.preacher === 'string' ? row.preacher : '',
    status: row.status || 'ready',
    autoStarted: Boolean(row.auto_started),
    startedAt: row.started_at ? new Date(row.started_at).toISOString() : new Date().toISOString(),
    endedAt: row.ended_at ? new Date(row.ended_at).toISOString() : null,
    durationSec: Number(row.duration_sec || 0),
    segments: Array.isArray(row.segments) ? row.segments : [],
    fullText: row.full_text || '',
    summary: row.summary || '',
    keyPoints: Array.isArray(row.key_points) ? row.key_points : [],
    scriptures: Array.isArray(row.scriptures) ? row.scriptures : [],
    error: row.error_message || '',
  };
}

export class SermonTranscriptManager {
  constructor({
    pool = null,
    audioStreamUrl = '',
    togetherApiKey = '',
    togetherApiBase = DEFAULT_TOGETHER_BASE,
    whisperModel = DEFAULT_WHISPER_MODEL,
    summaryModel = DEFAULT_SUMMARY_MODEL,
    chunkSeconds = DEFAULT_CHUNK_SECONDS,
    autoSchedule = true,
    autoProgramIds = DEFAULT_AUTO_TRANSCRIPT_PROGRAM_IDS,
    getProgramas = null,
    scheduleDay = 0,
    scheduleStart = '11:00',
    scheduleDurationMin = 60,
    onChange = null,
    transcribeFn = transcribeChunkWithTogether,
    summarizeFn = summarizeSermonWithTogether,
    silenceCheckFn = isAudioChunkSilent,
    spawnImpl = spawn,
    reconnectDelayMs = 8000,
  } = {}) {
    this.pool = pool;
    this.audioStreamUrl = audioStreamUrl;
    this.togetherApiKey = togetherApiKey;
    this.togetherApiBase = togetherApiBase;
    this.whisperModel = whisperModel;
    this.summaryModel = summaryModel;
    this.chunkSeconds = Math.max(8, Number(chunkSeconds) || DEFAULT_CHUNK_SECONDS);
    this.autoSchedule = Boolean(autoSchedule);
    this.autoProgramIds = Array.isArray(autoProgramIds)
      ? Array.from(new Set(autoProgramIds.map((id) => String(id || '').trim()).filter(Boolean)))
      : [...DEFAULT_AUTO_TRANSCRIPT_PROGRAM_IDS];
    this.getProgramas = typeof getProgramas === 'function' ? getProgramas : null;
    this.scheduleConfig = {
      day: Number(scheduleDay),
      startTime: String(scheduleStart || '11:00'),
      durationMin: Number(scheduleDurationMin) || 60,
    };
    this.onChange = onChange;
    this.transcribeFn = transcribeFn;
    this.summarizeFn = summarizeFn;
    this.silenceCheckFn = typeof silenceCheckFn === 'function' ? silenceCheckFn : null;
    this.spawnImpl = spawnImpl;
    this.reconnectDelayMs = Math.max(50, Number(reconnectDelayMs) || 8000);

    this.items = [];
    this.active = null;
    this.ffmpegProc = null;
    this.tempDir = '';
    this.pollTimer = null;
    this.schedulerTimer = null;
    this.reconnectTimer = null;
    this.captureSeq = 0;
    this.stopping = false;
    this.processedFiles = new Set();
    this.processingQueue = Promise.resolve();
    this.manuallyStoppedSlotKey = '';
    this.citationContext = null;
    this.citationContextAtMs = 0;
  }

  async init() {
    if (this.pool) {
      await this.pool.query(`CREATE TABLE IF NOT EXISTS sermon_transcripts (
        id TEXT PRIMARY KEY,
        program_id TEXT NOT NULL DEFAULT 'sermon-pastoral',
        program_name TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        preacher TEXT NOT NULL,
        status TEXT NOT NULL,
        auto_started BOOLEAN NOT NULL DEFAULT FALSE,
        started_at TIMESTAMPTZ NOT NULL,
        ended_at TIMESTAMPTZ,
        duration_sec INT NOT NULL DEFAULT 0,
        segments JSONB NOT NULL DEFAULT '[]'::jsonb,
        full_text TEXT NOT NULL DEFAULT '',
        summary TEXT NOT NULL DEFAULT '',
        key_points JSONB NOT NULL DEFAULT '[]'::jsonb,
        scriptures JSONB NOT NULL DEFAULT '[]'::jsonb,
        error_message TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);
      await this.pool.query(`ALTER TABLE sermon_transcripts ADD COLUMN IF NOT EXISTS program_name TEXT NOT NULL DEFAULT ''`);
      // Any leftover 'live' rows from an abrupt restart are safely finalized as 'ready'
      await this.pool.query(
        `UPDATE sermon_transcripts SET status='ready', ended_at=COALESCE(ended_at, NOW()) WHERE status IN ('live', 'summarizing')`
      );
      const { rows } = await this.pool.query(
        `SELECT * FROM sermon_transcripts ORDER BY started_at DESC LIMIT $1`,
        [DEFAULT_MAX_HISTORY]
      );
      this.items = rows.map(hydrateRow);
    }

    if (this.autoSchedule && this.togetherApiKey && this.audioStreamUrl) {
      this.startAutoScheduler();
    }
  }

  startAutoScheduler() {
    if (this.schedulerTimer) return;
    const tick = () => {
      this.checkScheduleTick().catch((err) => {
        console.warn('[sermon-transcript] scheduler tick error:', err?.message || err);
      });
    };
    this.schedulerTimer = setInterval(tick, 30000);
    if (typeof this.schedulerTimer.unref === 'function') this.schedulerTimer.unref();
    tick();
  }

  resolveActiveAutoProgram(now = new Date()) {
    if (this.getProgramas) {
      const doc = this.getProgramas();
      if (doc && Array.isArray(doc.programs)) {
        const activeProg = currentProgram(doc, now);
        if (activeProg && this.autoProgramIds.includes(activeProg.programId)) {
          return {
            programId: activeProg.programId,
            programName: activeProg.name,
            preacher: activeProg.conductor || '',
          };
        }
        // Fallback: if sermon-pastoral is enabled in code but hasn't been synced into DB yet, still honor Sunday 11:00-12:00
        if (
          this.autoProgramIds.includes(DEFAULT_SERMON_PROGRAM_ID) &&
          !doc.programs.some((p) => p.id === DEFAULT_SERMON_PROGRAM_ID) &&
          isSermonScheduleWindow(now, this.scheduleConfig)
        ) {
          return {
            programId: DEFAULT_SERMON_PROGRAM_ID,
            programName: DEFAULT_SERMON_PROGRAM_NAME,
            preacher: DEFAULT_PREACHER,
          };
        }
        return null;
      }
    }
    if (isSermonScheduleWindow(now, this.scheduleConfig)) {
      return {
        programId: DEFAULT_SERMON_PROGRAM_ID,
        programName: DEFAULT_SERMON_PROGRAM_NAME,
        preacher: DEFAULT_PREACHER,
      };
    }
    return null;
  }

  async checkScheduleTick(now = new Date()) {
    if (!this.autoSchedule || !this.togetherApiKey || !this.audioStreamUrl) return;
    const matched = this.resolveActiveAutoProgram(now);
    const { dateKey } = getCaracasParts(now);

    if (matched) {
      const slotKey = `${dateKey}:${matched.programId}`;
      if (this.active && this.active.autoStarted && this.active.programId !== matched.programId) {
        await this.stop({ manual: false });
      }
      if (!this.active && this.manuallyStoppedSlotKey !== slotKey) {
        await this.start({
          programId: matched.programId,
          programName: matched.programName,
          preacher: matched.preacher,
          autoStarted: true,
          now,
        });
      }
    } else if (this.active && this.active.autoStarted) {
      await this.stop({ manual: false });
    }
  }

  async persistRecord(rec) {
    if (!this.pool) return;
    await this.pool.query(
      `INSERT INTO sermon_transcripts
        (id, program_id, program_name, title, preacher, status, auto_started, started_at, ended_at, duration_sec, segments, full_text, summary, key_points, scriptures, error_message)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14::jsonb,$15::jsonb,$16)
       ON CONFLICT (id) DO UPDATE SET
         program_name=EXCLUDED.program_name,
         title=EXCLUDED.title,
         preacher=EXCLUDED.preacher,
         status=EXCLUDED.status,
         ended_at=EXCLUDED.ended_at,
         duration_sec=EXCLUDED.duration_sec,
         segments=EXCLUDED.segments,
         full_text=EXCLUDED.full_text,
         summary=EXCLUDED.summary,
         key_points=EXCLUDED.key_points,
         scriptures=EXCLUDED.scriptures,
         error_message=EXCLUDED.error_message`,
      [
        rec.id,
        rec.programId,
        rec.programName || '',
        rec.title,
        rec.preacher,
        rec.status,
        rec.autoStarted,
        rec.startedAt,
        rec.endedAt,
        rec.durationSec,
        JSON.stringify(rec.segments),
        rec.fullText,
        rec.summary,
        JSON.stringify(rec.keyPoints),
        JSON.stringify(rec.scriptures),
        rec.error || '',
      ]
    );
  }

  emitChange() {
    this.onChange?.(this.getSnapshot());
  }

  getSnapshot() {
    const readyItems = this.items.filter((item) => item.status === 'ready' && (item.fullText || item.segments.length > 0));
    const latest = readyItems[0] || null;
    const history = readyItems.slice(0, 12).map((item) => ({
      id: item.id,
      programId: item.programId,
      programName: item.programName,
      title: item.title,
      preacher: item.preacher,
      startedAt: item.startedAt,
      endedAt: item.endedAt,
      durationSec: item.durationSec,
      summary: item.summary,
      scriptures: item.scriptures,
      segmentCount: item.segments.length,
    }));
    return {
      configured: Boolean(this.togetherApiKey),
      autoSchedule: this.autoSchedule,
      autoProgramIds: [...this.autoProgramIds],
      schedule: {
        ...this.scheduleConfig,
        timezone: CARACAS_TZ,
        programId: DEFAULT_SERMON_PROGRAM_ID,
      },
      active: this.active ? { ...this.active } : null,
      latest: latest ? { ...latest } : null,
      history,
      updatedAt: new Date().toISOString(),
    };
  }

  getById(id) {
    if (this.active && this.active.id === id) return { ...this.active };
    const found = this.items.find((item) => item.id === id);
    return found ? { ...found } : null;
  }

  async start({
    programId,
    programName,
    title,
    preacher,
    autoStarted = false,
    now = new Date(),
    skipCapture = false,
  } = {}) {
    if (!this.togetherApiKey && !skipCapture) {
      throw new Error('TOGETHER_API_KEY no está configurada en el servidor');
    }
    if (this.active) {
      throw new Error('Ya hay una transcripción en curso');
    }
    const resolvedProgramId = String(programId || '').trim() || DEFAULT_SERMON_PROGRAM_ID;
    const resolvedProgramName =
      String(programName || '').trim() ||
      (resolvedProgramId === DEFAULT_SERMON_PROGRAM_ID ? DEFAULT_SERMON_PROGRAM_NAME : resolvedProgramId);
    const resolvedPreacher =
      preacher !== undefined
        ? String(preacher || '').trim()
        : resolvedProgramId === DEFAULT_SERMON_PROGRAM_ID
          ? DEFAULT_PREACHER
          : '';
    const id = `sermon_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const record = {
      id,
      programId: resolvedProgramId,
      programName: resolvedProgramName,
      title: String(title || '').trim() || formatCaracasSermonTitle(now, resolvedProgramName),
      preacher: resolvedPreacher,
      status: 'live',
      autoStarted: Boolean(autoStarted),
      startedAt: now.toISOString(),
      endedAt: null,
      durationSec: 0,
      segments: [],
      fullText: '',
      summary: '',
      keyPoints: [],
      scriptures: [],
      error: '',
    };
    this.active = record;
    this.items = [record, ...this.items.filter((i) => i.id !== record.id)].slice(0, DEFAULT_MAX_HISTORY);
    this.processedFiles.clear();
    this.citationContext = null;
    this.citationContextAtMs = 0;
    await this.persistRecord(record);
    this.emitChange();

    if (!skipCapture && this.audioStreamUrl) {
      await this.startCaptureProcess(record);
    }
    return { ...record };
  }

  async startCaptureProcess(record) {
    this.stopping = false;
    this.captureSeq = 0;
    this.tempDir = await fs.mkdtemp(path.join(os.tmpdir(), `hermon-sermon-${record.id}-`));
    this.spawnFfmpegCapture();

    this.pollTimer = setInterval(() => {
      this.scanCompletedChunks(false).catch(() => {});
    }, 2500);
    if (typeof this.pollTimer.unref === 'function') this.pollTimer.unref();
  }

  spawnFfmpegCapture() {
    if (!this.active || this.stopping || !this.tempDir) return;
    this.captureSeq += 1;
    const seqPrefix = String(this.captureSeq).padStart(3, '0');
    const pattern = path.join(this.tempDir, `chunk_${seqPrefix}_%05d.mp3`);
    const args = buildSermonFfmpegArgs({
      streamUrl: this.audioStreamUrl,
      outputPattern: pattern,
      chunkSeconds: this.chunkSeconds,
    });
    const proc = this.spawnImpl('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    this.ffmpegProc = proc;

    proc.stderr?.on('data', (buf) => {
      const msg = buf.toString('utf8').trim();
      if (msg && /error|failed|refused|404|502|503/i.test(msg)) {
        console.warn('[sermon-transcript ffmpeg]', msg.slice(0, 220));
      }
    });

    proc.on('exit', () => {
      if (this.ffmpegProc === proc) {
        this.ffmpegProc = null;
      }
      if (this.active && !this.stopping) {
        this.scanCompletedChunks(true).catch(() => {});
        if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          this.spawnFfmpegCapture();
        }, this.reconnectDelayMs);
        if (typeof this.reconnectTimer.unref === 'function') this.reconnectTimer.unref();
      }
    });
  }

  async scanCompletedChunks(includeLast = false) {
    if (!this.tempDir || !this.active) return;
    let entries;
    try {
      entries = (await fs.readdir(this.tempDir))
        .filter((f) => /^chunk_(?:\d+_)?\d+\.mp3$/.test(f))
        .sort();
    } catch {
      return;
    }
    if (entries.length === 0) return;
    const readyFiles = includeLast ? entries : entries.slice(0, -1);
    for (const file of readyFiles) {
      if (this.processedFiles.has(file)) continue;
      this.processedFiles.add(file);
      const fullPath = path.join(this.tempDir, file);
      this.processingQueue = this.processingQueue
        .then(() => this.processChunkFile(fullPath, file))
        .catch((err) => {
          console.warn('[sermon-transcript] chunk error:', err?.message || err);
        });
    }
    if (includeLast) {
      await this.processingQueue;
    }
  }

  async processChunkFile(fullPath, filename) {
    if (!this.active) return;
    let buf;
    let silent = false;
    try {
      buf = await fs.readFile(fullPath);
      if (buf && buf.length >= 6000 && this.silenceCheckFn) {
        silent = await this.silenceCheckFn(fullPath).catch(() => false);
      }
      await fs.unlink(fullPath).catch(() => {});
    } catch {
      return;
    }
    // Skip tiny/empty chunks (< 6 KB is < ~1.5s of 32 kbps MP3) or local silence
    if (!buf || buf.length < 6000 || silent) return;

    // Deliberately omit prompt & previous-chunk tail to prevent Whisper prompt-echo hallucination loops on music/pauses
    const text = await this.transcribeFn({
      apiKey: this.togetherApiKey,
      apiBase: this.togetherApiBase,
      model: this.whisperModel,
      audioBuffer: buf,
      filename,
      prompt: '',
    });
    if (!text) return;
    await this.appendSegment(text);
  }

  async appendSegment(text, timestamp = new Date()) {
    if (!this.active) return null;
    const cleaned = cleanTranscriptChunk(text);
    if (!cleaned) return null;
    if (isNearDuplicateSegment(cleaned, this.active.segments)) return null;
    const startedMs = new Date(this.active.startedAt).getTime();
    const elapsedSec = Math.max(0, Math.round((timestamp.getTime() - startedMs) / 1000));
    // Reuse recent Bible book/chapter context across consecutive chunks (up to 5 minutes)
    const nowMs = timestamp.getTime();
    const usableContext =
      this.citationContext && nowMs - this.citationContextAtMs <= 5 * 60 * 1000
        ? this.citationContext
        : null;
    const { references, context: nextContext } = extractBibleCitationsDetailed(cleaned, usableContext);
    if (nextContext) {
      this.citationContext = nextContext;
      this.citationContextAtMs = nowMs;
    }
    const seg = {
      id: `seg_${this.active.segments.length + 1}`,
      index: this.active.segments.length,
      timestamp: timestamp.toISOString(),
      elapsedSec,
      text: cleaned,
      references,
    };
    this.active.segments = [...this.active.segments, seg];
    this.active.fullText = this.active.segments.map((s) => s.text).join('\n\n');
    this.active.durationSec = elapsedSec;
    if (references.length > 0) {
      this.active.scriptures = Array.from(new Set([...this.active.scriptures, ...references])).slice(0, 24);
    }
    await this.persistRecord(this.active);
    this.emitChange();
    return seg;
  }

  async stop({ manual = true } = {}) {
    if (!this.active) {
      throw new Error('No hay ninguna transcripción activa');
    }
    const target = this.active;
    this.stopping = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (manual) {
      const { dateKey } = getCaracasParts(new Date());
      this.manuallyStoppedSlotKey = `${dateKey}:${target.programId}`;
    }

    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }

    if (this.ffmpegProc) {
      const proc = this.ffmpegProc;
      this.ffmpegProc = null;
      await new Promise((resolve) => {
        const timeout = setTimeout(() => {
          try { proc.kill('SIGKILL'); } catch { /* ignore */ }
          resolve();
        }, 4000);
        proc.once('exit', () => {
          clearTimeout(timeout);
          resolve();
        });
        try { proc.kill('SIGINT'); } catch { resolve(); }
      });
    }

    // Flush any final pending audio chunk
    await this.scanCompletedChunks(true).catch(() => {});
    if (this.tempDir) {
      await fs.rm(this.tempDir, { recursive: true, force: true }).catch(() => {});
      this.tempDir = '';
    }

    target.status = 'summarizing';
    target.endedAt = new Date().toISOString();
    target.durationSec = Math.max(
      target.durationSec,
      Math.round((new Date(target.endedAt).getTime() - new Date(target.startedAt).getTime()) / 1000)
    );
    await this.persistRecord(target);
    this.emitChange();

    try {
      if (this.togetherApiKey && target.fullText.length >= 120) {
        const aiSummary = await this.summarizeFn({
          apiKey: this.togetherApiKey,
          apiBase: this.togetherApiBase,
          model: this.summaryModel,
          programName: target.programName,
          title: target.title,
          preacher: target.preacher,
          fullText: target.fullText,
          scriptures: target.scriptures,
        });
        target.summary = aiSummary.summary || target.summary;
        target.keyPoints = aiSummary.keyPoints?.length ? aiSummary.keyPoints : target.keyPoints;
        target.scriptures = aiSummary.scriptures?.length ? aiSummary.scriptures : target.scriptures;
      }
    } catch (err) {
      console.warn('[sermon-transcript] summary skipped:', err?.message || err);
    }

    target.status = 'ready';
    this.active = null;
    this.items = [target, ...this.items.filter((i) => i.id !== target.id)].slice(0, DEFAULT_MAX_HISTORY);
    await this.persistRecord(target);
    this.emitChange();
    return { ...target };
  }

  async updateMetadata(id, patch = {}) {
    const target = this.active?.id === id ? this.active : this.items.find((i) => i.id === id);
    if (!target) throw new Error('Transcripción no encontrada');
    if (typeof patch.title === 'string' && patch.title.trim()) {
      target.title = patch.title.trim().slice(0, 140);
    }
    if (typeof patch.preacher === 'string' && patch.preacher.trim()) {
      target.preacher = patch.preacher.trim().slice(0, 100);
    }
    if (typeof patch.summary === 'string') {
      target.summary = patch.summary.trim().slice(0, 1200);
    }
    await this.persistRecord(target);
    this.emitChange();
    return { ...target };
  }

  async deleteTranscript(id) {
    if (this.active?.id === id) {
      throw new Error('Detén la transcripción en curso antes de eliminarla');
    }
    const idx = this.items.findIndex((i) => i.id === id);
    if (idx < 0) throw new Error('Transcripción no encontrada');
    this.items.splice(idx, 1);
    if (this.pool) {
      await this.pool.query('DELETE FROM sermon_transcripts WHERE id = $1', [id]);
    }
    this.emitChange();
    return { deleted: id };
  }

  async shutdown() {
    if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.active) {
      await this.stop({ manual: false }).catch(() => {});
    }
  }
}

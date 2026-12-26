import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { currentProgram } from './programas.js';

export const DEFAULT_AUDIO_STREAM_URL = 'https://app0102.sonicpanelradio.com/8840/stream';
export const DEFAULT_RECORDINGS_QUOTA_GB = 40;
const MIN_VALID_AUDIO_BYTES = 1024;
const MIN_VALID_VIDEO_BYTES = 8192;

const SPANISH_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export function formatCaracasDate(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Caracas',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  );
  const monthIdx = Math.max(0, Math.min(11, Number(parts.month) - 1));
  return {
    isoDate: `${parts.year}-${parts.month}-${parts.day}`,
    humanDate: `${Number(parts.day)} ${SPANISH_MONTHS[monthIdx]} ${parts.year}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

export function normalizeTags(input) {
  const rawList = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(',')
      : [];
  const seen = new Set();
  const result = [];
  for (const raw of rawList) {
    const clean = String(raw || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 40);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
    if (result.length >= 15) break;
  }
  return result;
}

export function sanitizeDownloadFilename(title, startedAt, ext = '.mp4') {
  const { isoDate } = formatCaracasDate(startedAt ? new Date(startedAt) : new Date());
  const slug = String(title || 'grabacion')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'grabacion';
  const cleanExt = ext.startsWith('.') ? ext : `.${ext}`;
  return `${isoDate}_${slug}${cleanExt}`;
}

export function normalizeStreamId(raw) {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  return clean.slice(0, 64);
}

/**
 * Auto-detects the active scheduled program in America/Caracas and produces
 * smart initial metadata for a new recording session.
 */
export function buildRecordingDefaults(programasDoc, now = new Date(), overrides = {}) {
  const detected = programasDoc ? currentProgram(programasDoc, now) : null;
  const { humanDate, time } = formatCaracasDate(now);

  let chosenProgram = null;
  if (overrides.programId && programasDoc?.programs) {
    chosenProgram = programasDoc.programs.find((p) => p.id === overrides.programId) || null;
  }

  const programId =
    overrides.programId !== undefined
      ? String(overrides.programId || '').trim()
      : chosenProgram?.id || detected?.programId || '';

  const programName =
    overrides.programName !== undefined
      ? String(overrides.programName || '').trim()
      : chosenProgram?.name || detected?.name || '';

  const programImage =
    overrides.programImage !== undefined
      ? String(overrides.programImage || '').trim()
      : chosenProgram?.image || detected?.image || '';

  const conductor =
    overrides.conductor !== undefined
      ? String(overrides.conductor || '').trim()
      : chosenProgram?.conductor || detected?.conductor || '';

  const defaultTitle = programName
    ? `${programName} · ${humanDate}`
    : `Transmisión Especial · ${humanDate} (${time})`;

  const title = String(overrides.title || '').trim() || defaultTitle;
  const notes = String(overrides.notes || '').trim().slice(0, 2000);

  const autoTags = [];
  if (programName) autoTags.push(programName);
  else autoTags.push('Especial');
  const tags = overrides.tags !== undefined ? normalizeTags(overrides.tags) : normalizeTags(autoTags);

  return {
    title: title.slice(0, 160),
    programId,
    programName,
    programImage,
    conductor: conductor.slice(0, 120),
    notes,
    tags,
    autoDetected: Boolean(!overrides.programId && detected),
  };
}

export function buildAudioFfmpegArgs(streamUrl, outputPath) {
  return [
    '-hide_banner',
    '-loglevel', 'warning',
    '-reconnect', '1',
    '-reconnect_streamed', '1',
    '-reconnect_delay_max', '5',
    '-i', streamUrl,
    '-vn',
    '-c:a', 'aac',
    '-b:a', '64k',
    '-ac', '2',
    '-ar', '44100',
    '-f', 'matroska',
    '-y',
    outputPath,
  ];
}

export function buildVideoFfmpegArgs(rtspUrl, outputPath) {
  return [
    '-hide_banner',
    '-loglevel', 'warning',
    '-rtsp_transport', 'tcp',
    '-fflags', '+genpts',
    '-i', rtspUrl,
    '-an',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '28',
    '-pix_fmt', 'yuv420p',
    '-vf', "scale='min(1280,iw)':-2",
    '-r', '24',
    '-g', '48',
    '-f', 'matroska',
    '-y',
    outputPath,
  ];
}

export function buildStudioSyncedFfmpegArgs(rtspUrl, outputPath) {
  return [
    '-hide_banner',
    '-loglevel', 'warning',
    '-rtsp_transport', 'tcp',
    '-fflags', '+genpts',
    '-i', rtspUrl,
    '-map', '0:v:0?',
    '-map', '0:a:0?',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '28',
    '-pix_fmt', 'yuv420p',
    '-vf', "scale='min(1280,iw)':-2",
    '-r', '24',
    '-g', '48',
    '-c:a', 'aac',
    '-b:a', '96k',
    '-ac', '2',
    '-ar', '48000',
    '-f', 'matroska',
    '-y',
    outputPath,
  ];
}

export function buildStudioAudioOnlyFfmpegArgs(rtspUrl, outputPath) {
  return [
    '-hide_banner',
    '-loglevel', 'warning',
    '-rtsp_transport', 'tcp',
    '-fflags', '+genpts',
    '-i', rtspUrl,
    '-vn',
    '-c:a', 'aac',
    '-b:a', '96k',
    '-ac', '2',
    '-ar', '48000',
    '-f', 'matroska',
    '-y',
    outputPath,
  ];
}

export function createSignedToken(secret, payloadObj, ttlSec = 60) {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const body = Buffer.from(JSON.stringify({ ...payloadObj, exp }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifySignedToken(secret, token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function mapRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    status: row.status,
    mode: row.mode,
    title: row.title,
    programId: row.program_id || '',
    programName: row.program_name || '',
    programImage: row.program_image || '',
    conductor: row.conductor || '',
    notes: row.notes || '',
    tags: Array.isArray(row.tags) ? row.tags : [],
    visibility: row.visibility || 'internal',
    startedAt: row.started_at instanceof Date ? row.started_at.toISOString() : row.started_at,
    endedAt: row.ended_at ? (row.ended_at instanceof Date ? row.ended_at.toISOString() : row.ended_at) : null,
    durationSec: Number(row.duration_sec || 0),
    sizeBytes: Number(row.size_bytes || 0),
    filename: row.filename || '',
    mimeType: row.mime_type || '',
    hasVideo: Boolean(row.has_video),
    videoStreamId: row.video_stream_id || '',
    errorMessage: row.error_message || '',
    createdBy: row.created_by || '',
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at,
  };
}

function runExec(cmd, args, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch { /* ignore */ }
      reject(new Error(`${cmd} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    proc.stdout.on('data', (d) => { stdout += d.toString(); });
    proc.stderr.on('data', (d) => { stderr += d.toString(); });
    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${cmd} exited with code ${code}: ${stderr.slice(-400)}`));
    });
  });
}

function stopFfmpegProcess(proc, graceMs = 6000) {
  return new Promise((resolve) => {
    if (!proc || proc.exitCode !== null || proc.killed) {
      resolve();
      return;
    }
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(killTimer);
      resolve();
    };
    proc.once('close', done);
    proc.once('exit', done);
    try {
      proc.stdin?.write('q\n');
    } catch {
      // Ignore broken stdin pipe
    }
    try {
      proc.kill('SIGINT');
    } catch {
      // Ignore
    }
    const killTimer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // Ignore
      }
      done();
    }, graceMs);
  });
}

async function probeDurationSec(filePath) {
  try {
    const { stdout } = await runExec(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', filePath],
      15000
    );
    const val = parseFloat(stdout.trim());
    return Number.isFinite(val) && val > 0 ? Math.round(val) : 0;
  } catch {
    return 0;
  }
}

async function fileSizeIfExists(filePath) {
  try {
    const st = await fsp.stat(filePath);
    return st.isFile() ? st.size : 0;
  } catch {
    return 0;
  }
}

export class RecordingManager {
  constructor(options = {}) {
    this.pool = options.pool || null;
    this.recordingsDir = options.recordingsDir || '/var/lib/hermon-radio/recordings';
    this.tmpDir = path.join(this.recordingsDir, '.tmp');
    this.audioStreamUrl = options.audioStreamUrl || DEFAULT_AUDIO_STREAM_URL;
    this.mediamtxRtspBase = (options.mediamtxRtspBase || 'rtsp://127.0.0.1:8554').replace(/\/$/, '');
    this.mediamtxApiBase = (options.mediamtxApiBase || 'http://127.0.0.1:9997').replace(/\/$/, '');
    this.whipPublicBase = (options.whipPublicBase || '').replace(/\/$/, '');
    this.whipIngestKey = options.whipIngestKey || '';
    this.quotaGb = Number(options.quotaGb) || DEFAULT_RECORDINGS_QUOTA_GB;
    this.getProgramas = options.getProgramas || (() => null);
    this.onChange = options.onChange || (() => {});

    this.memoryRecords = new Map();
    this.activeSession = null;
    this.videoPollTimer = null;
    this.stoppingPromise = null;
  }

  getWhipPublishBase() {
    if (!this.whipPublicBase || !this.whipIngestKey) return '';
    return `${this.whipPublicBase}/${this.whipIngestKey}`;
  }

  async init() {
    await fsp.mkdir(this.recordingsDir, { recursive: true });
    await fsp.mkdir(this.tmpDir, { recursive: true });

    if (this.pool) {
      await this.pool.query(`CREATE TABLE IF NOT EXISTS recordings (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        mode TEXT NOT NULL,
        title TEXT NOT NULL,
        program_id TEXT NOT NULL DEFAULT '',
        program_name TEXT NOT NULL DEFAULT '',
        program_image TEXT NOT NULL DEFAULT '',
        conductor TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        tags JSONB NOT NULL DEFAULT '[]'::jsonb,
        visibility TEXT NOT NULL DEFAULT 'internal',
        started_at TIMESTAMPTZ NOT NULL,
        ended_at TIMESTAMPTZ,
        duration_sec INTEGER NOT NULL DEFAULT 0,
        size_bytes BIGINT NOT NULL DEFAULT 0,
        filename TEXT NOT NULL DEFAULT '',
        mime_type TEXT NOT NULL DEFAULT '',
        has_video BOOLEAN NOT NULL DEFAULT FALSE,
        video_stream_id TEXT NOT NULL DEFAULT '',
        error_message TEXT NOT NULL DEFAULT '',
        created_by TEXT NOT NULL DEFAULT '',
        updated_at TIMESTAMPTZ NOT NULL
      )`);
      // Mark any stale in-flight sessions from a prior crash as failed cleanly
      await this.pool.query(
        `UPDATE recordings
         SET status='failed', error_message='Grabación interrumpida por reinicio del servidor', ended_at=COALESCE(ended_at, NOW()), updated_at=NOW()
         WHERE status IN ('recording', 'processing')`
      );
    }
  }

  async upsertRecord(rec) {
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO recordings (
          id, status, mode, title, program_id, program_name, program_image, conductor, notes, tags,
          visibility, started_at, ended_at, duration_sec, size_bytes, filename, mime_type,
          has_video, video_stream_id, error_message, created_by, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
        ON CONFLICT (id) DO UPDATE SET
          status=$2, mode=$3, title=$4, program_id=$5, program_name=$6, program_image=$7,
          conductor=$8, notes=$9, tags=$10::jsonb, visibility=$11, ended_at=$13,
          duration_sec=$14, size_bytes=$15, filename=$16, mime_type=$17, has_video=$18,
          video_stream_id=$19, error_message=$20, updated_at=$22`,
        [
          rec.id,
          rec.status,
          rec.mode,
          rec.title,
          rec.programId,
          rec.programName,
          rec.programImage,
          rec.conductor,
          rec.notes,
          JSON.stringify(rec.tags || []),
          rec.visibility || 'internal',
          rec.startedAt,
          rec.endedAt,
          rec.durationSec || 0,
          rec.sizeBytes || 0,
          rec.filename || '',
          rec.mimeType || '',
          Boolean(rec.hasVideo),
          rec.videoStreamId || '',
          rec.errorMessage || '',
          rec.createdBy || '',
          rec.updatedAt,
        ]
      );
    } else {
      this.memoryRecords.set(rec.id, { ...rec });
    }
    return rec;
  }

  async getById(id) {
    if (this.pool) {
      const { rows } = await this.pool.query('SELECT * FROM recordings WHERE id=$1', [id]);
      return mapRow(rows[0]);
    }
    const rec = this.memoryRecords.get(id);
    return rec ? { ...rec } : null;
  }

  async listAll() {
    if (this.pool) {
      const { rows } = await this.pool.query('SELECT * FROM recordings ORDER BY started_at DESC LIMIT 500');
      return rows.map(mapRow);
    }
    return Array.from(this.memoryRecords.values()).sort((a, b) =>
      String(b.startedAt).localeCompare(String(a.startedAt))
    );
  }

  async getStorageStats() {
    let usedBytes = 0;
    let fileCount = 0;
    try {
      const entries = await fsp.readdir(this.recordingsDir, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isFile() || entry.name.startsWith('.')) continue;
        const st = await fsp.stat(path.join(this.recordingsDir, entry.name)).catch(() => null);
        if (st?.isFile()) {
          usedBytes += st.size;
          fileCount += 1;
        }
      }
    } catch {
      // Ignore
    }
    const quotaBytes = this.quotaGb * 1024 * 1024 * 1024;
    let diskFreeBytes = 0;
    try {
      if (fsp.statfs) {
        const fsStats = await fsp.statfs(this.recordingsDir);
        diskFreeBytes = Number(fsStats.bavail) * Number(fsStats.bsize);
      }
    } catch {
      // Ignore
    }
    return {
      usedBytes,
      quotaBytes,
      quotaGb: this.quotaGb,
      diskFreeBytes,
      fileCount,
      percentUsed: quotaBytes > 0 ? Math.min(100, Math.round((usedBytes / quotaBytes) * 100)) : 0,
    };
  }

  getActiveSummary() {
    if (!this.activeSession) return null;
    const s = this.activeSession;
    return {
      id: s.record.id,
      status: s.record.status,
      mode: s.hasVideo ? 'video_audio' : 'audio',
      title: s.record.title,
      programId: s.record.programId,
      programName: s.record.programName,
      programImage: s.record.programImage,
      conductor: s.record.conductor,
      tags: s.record.tags,
      startedAt: s.record.startedAt,
      hasVideo: s.hasVideo,
      videoConnected: s.videoConnected,
      videoStreamId: s.activeVideoPath || s.requestedStreamId || '',
      audioConnected: s.audioConnected,
    };
  }

  async getSnapshot() {
    const [recordings, storage] = await Promise.all([this.listAll(), this.getStorageStats()]);
    return {
      active: this.getActiveSummary(),
      recordings,
      storage,
      whipPublishBase: this.getWhipPublishBase(),
      timestamp: new Date().toISOString(),
    };
  }

  async emitUpdate() {
    try {
      const snap = await this.getSnapshot();
      this.onChange(snap);
    } catch {
      // Ignore broadcast errors
    }
  }

  async checkActiveMediamtxPath(preferredStreamId = '') {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${this.mediamtxApiBase}/v3/paths/list`, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) return '';
      const data = await res.json();
      const readyItems = (data?.items || []).filter((item) => item?.ready && item?.name);
      if (!readyItems.length) return '';
      if (preferredStreamId) {
        const exact = readyItems.find((item) => item.name === preferredStreamId);
        if (exact) return exact.name;
      }
      return readyItems[0].name;
    } catch {
      return '';
    }
  }

  spawnVideoCapture(session, mtxPath) {
    if (!this.activeSession || this.activeSession.record.id !== session.record.id) return;
    if (session.stopping || session.videoProc) return;

    const segIdx = session.videoFiles.length;
    const segPath = path.join(this.tmpDir, `${session.record.id}_video_${segIdx}.mkv`);
    const rtspUrl = `${this.mediamtxRtspBase}/${encodeURIComponent(mtxPath)}`;
    const proc = spawn('ffmpeg', buildVideoFfmpegArgs(rtspUrl, segPath), {
      stdio: ['pipe', 'ignore', 'pipe'],
    });

    session.videoProc = proc;
    session.videoFiles.push(segPath);
    session.activeVideoPath = mtxPath;
    session.videoConnected = true;
    session.hasVideo = true;
    session.record.hasVideo = true;
    session.record.mode = 'video_audio';
    session.record.videoStreamId = mtxPath;
    session.record.updatedAt = new Date().toISOString();

    this.upsertRecord(session.record).then(() => this.emitUpdate()).catch(() => {});

    proc.stderr.on('data', (chunk) => {
      session.videoStderr = `${session.videoStderr}${chunk.toString()}`.slice(-1000);
    });

    proc.on('close', () => {
      if (session.videoProc === proc) {
        session.videoProc = null;
        session.videoConnected = false;
        this.emitUpdate();
      }
    });

    proc.on('error', () => {
      if (session.videoProc === proc) {
        session.videoProc = null;
        session.videoConnected = false;
        this.emitUpdate();
      }
    });
  }

  async startRecording(options = {}) {
    if (this.activeSession) {
      throw new Error('Ya hay una grabación en curso. Detén la actual antes de iniciar otra.');
    }

    const storage = await this.getStorageStats();
    if (storage.quotaBytes > 0 && storage.usedBytes >= storage.quotaBytes) {
      throw new Error(`Cuota de almacenamiento alcanzada (${storage.quotaGb} GB). Elimina grabaciones antiguas antes de grabar.`);
    }

    const now = new Date();
    const programasDoc = this.getProgramas();
    const meta = buildRecordingDefaults(programasDoc, now, options);
    const id = `rec_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const requestedStreamId = normalizeStreamId(options.streamId || 'radiohermon_live');
    const audioSource = options.audioSource === 'studio' ? 'studio' : 'radio';
    const studioAudioOnly = Boolean(options.studioAudioOnly);

    const record = {
      id,
      status: 'recording',
      mode: 'audio',
      title: meta.title,
      programId: meta.programId,
      programName: meta.programName,
      programImage: meta.programImage,
      conductor: meta.conductor,
      notes: meta.notes,
      tags: meta.tags,
      visibility: 'internal',
      startedAt: now.toISOString(),
      endedAt: null,
      durationSec: 0,
      sizeBytes: 0,
      filename: '',
      mimeType: '',
      hasVideo: false,
      videoStreamId: requestedStreamId,
      errorMessage: '',
      createdBy: String(options.actor || ''),
      updatedAt: now.toISOString(),
    };

    await this.upsertRecord(record);

    const audioFile = path.join(this.tmpDir, `${id}_audio.mka`);
    let studioMtxPath = '';
    if (audioSource === 'studio') {
      // Allow brief WHIP warmup window (~2.4s) when "Transmitir y Grabar" starts right after publish
      for (let attempt = 0; attempt < 4; attempt += 1) {
        studioMtxPath = await this.checkActiveMediamtxPath(requestedStreamId);
        if (studioMtxPath) break;
        if (attempt < 3) await new Promise((r) => setTimeout(r, 800));
      }
    }

    const useStudioSyncedAv = Boolean(audioSource === 'studio' && studioMtxPath && !studioAudioOnly);
    const useStudioAudioOnly = Boolean(audioSource === 'studio' && studioMtxPath && studioAudioOnly);

    let audioProc = null;
    if (useStudioAudioOnly) {
      const rtspUrl = `${this.mediamtxRtspBase}/${encodeURIComponent(studioMtxPath)}`;
      audioProc = spawn('ffmpeg', buildStudioAudioOnlyFfmpegArgs(rtspUrl, audioFile), {
        stdio: ['pipe', 'ignore', 'pipe'],
      });
    } else if (!useStudioSyncedAv) {
      audioProc = spawn('ffmpeg', buildAudioFfmpegArgs(this.audioStreamUrl, audioFile), {
        stdio: ['pipe', 'ignore', 'pipe'],
      });
    }

    const session = {
      record,
      requestedStreamId,
      audioSource,
      studioSyncedAv: useStudioSyncedAv,
      activeVideoPath: '',
      audioFile,
      audioProc,
      audioConnected: Boolean(audioProc || useStudioSyncedAv),
      audioStderr: '',
      videoProc: null,
      videoFiles: [],
      videoConnected: false,
      hasVideo: false,
      videoStderr: '',
      stopping: false,
    };

    this.activeSession = session;

    if (audioProc) {
      audioProc.stderr.on('data', (chunk) => {
        session.audioStderr = `${session.audioStderr}${chunk.toString()}`.slice(-1000);
      });

      audioProc.on('close', () => {
        session.audioConnected = false;
        if (!session.stopping) {
          this.emitUpdate();
        }
      });

      audioProc.on('error', (err) => {
        session.audioConnected = false;
        session.audioStderr = err.message;
      });
    }

    if (useStudioSyncedAv) {
      const segPath = path.join(this.tmpDir, `${id}_video_0.mkv`);
      const rtspUrl = `${this.mediamtxRtspBase}/${encodeURIComponent(studioMtxPath)}`;
      const proc = spawn('ffmpeg', buildStudioSyncedFfmpegArgs(rtspUrl, segPath), {
        stdio: ['pipe', 'ignore', 'pipe'],
      });
      session.videoProc = proc;
      session.videoFiles.push(segPath);
      session.activeVideoPath = studioMtxPath;
      session.videoConnected = true;
      session.hasVideo = true;
      session.record.hasVideo = true;
      session.record.mode = 'video_audio';
      session.record.videoStreamId = studioMtxPath;
      await this.upsertRecord(session.record);

      proc.stderr.on('data', (chunk) => {
        session.videoStderr = `${session.videoStderr}${chunk.toString()}`.slice(-1000);
      });
      proc.on('close', () => {
        if (session.videoProc === proc) {
          session.videoProc = null;
          session.videoConnected = false;
          session.audioConnected = false;
          this.emitUpdate();
        }
      });
      proc.on('error', () => {
        if (session.videoProc === proc) {
          session.videoProc = null;
          session.videoConnected = false;
          session.audioConnected = false;
          this.emitUpdate();
        }
      });
    } else if (!useStudioAudioOnly) {
      // Standard Cabina / Radio FM mode: immediately check MediaMTX for an already-live WHIP stream and poll every 2.5s
      const tryAttachVideo = async () => {
        if (!this.activeSession || this.activeSession.record.id !== id || session.stopping || session.videoProc) return;
        const mtxPath = await this.checkActiveMediamtxPath(requestedStreamId);
        if (mtxPath) {
          this.spawnVideoCapture(session, mtxPath);
        }
      };

      await tryAttachVideo();
      this.videoPollTimer = setInterval(tryAttachVideo, 2500);
    }

    await this.emitUpdate();
    return this.getActiveSummary();
  }

  async stopRecording() {
    if (this.stoppingPromise) return this.stoppingPromise;
    if (!this.activeSession) {
      throw new Error('No hay ninguna grabación activa en este momento.');
    }

    const session = this.activeSession;
    session.stopping = true;
    if (this.videoPollTimer) {
      clearInterval(this.videoPollTimer);
      this.videoPollTimer = null;
    }

    this.stoppingPromise = (async () => {
      try {
        session.record.status = 'processing';
        session.record.endedAt = new Date().toISOString();
        session.record.updatedAt = new Date().toISOString();
        await this.upsertRecord(session.record);
        await this.emitUpdate();

        await Promise.all([
          stopFfmpegProcess(session.audioProc),
          stopFfmpegProcess(session.videoProc),
        ]);

        const audioSize = await fileSizeIfExists(session.audioFile);
        const validVideoFiles = [];
        for (const vf of session.videoFiles) {
          const sz = await fileSizeIfExists(vf);
          if (sz >= MIN_VALID_VIDEO_BYTES) validVideoFiles.push(vf);
        }

        const hasAudio = audioSize >= MIN_VALID_AUDIO_BYTES;
        const hasVideo = validVideoFiles.length > 0;

        if (!hasAudio && !hasVideo) {
          throw new Error('No se recibió audio ni video válido durante la grabación.');
        }

        let mergedVideoFile = validVideoFiles[0] || '';
        const concatListPath = path.join(this.tmpDir, `${session.record.id}_vlist.txt`);
        if (validVideoFiles.length > 1) {
          const listBody = validVideoFiles
            .map((f) => `file '${f.replace(/'/g, "'\\''")}'`)
            .join('\n');
          await fsp.writeFile(concatListPath, `${listBody}\n`, 'utf8');
          mergedVideoFile = path.join(this.tmpDir, `${session.record.id}_video_merged.mkv`);
          await runExec('ffmpeg', [
            '-hide_banner', '-loglevel', 'warning',
            '-f', 'concat', '-safe', '0', '-i', concatListPath,
            '-c', 'copy', '-y', mergedVideoFile,
          ]);
        }

        let finalFilename = '';
        let mimeType = '';
        let finalPath = '';

        if (session.studioSyncedAv && hasVideo) {
          finalFilename = `${session.record.id}.mp4`;
          mimeType = 'video/mp4';
          finalPath = path.join(this.recordingsDir, finalFilename);
          // Studio synced recording already contains both H.264 video and AAC audio in lockstep
          await runExec('ffmpeg', [
            '-hide_banner', '-loglevel', 'warning',
            '-i', mergedVideoFile,
            '-c', 'copy',
            '-movflags', '+faststart',
            '-y',
            finalPath,
          ]);
        } else if (hasVideo && hasAudio) {
          finalFilename = `${session.record.id}.mp4`;
          mimeType = 'video/mp4';
          finalPath = path.join(this.recordingsDir, finalFilename);
          // Combine full video + full Icecast audio (no -shortest so audio is never truncated)
          await runExec('ffmpeg', [
            '-hide_banner', '-loglevel', 'warning',
            '-i', mergedVideoFile,
            '-i', session.audioFile,
            '-map', '0:v:0',
            '-map', '1:a:0',
            '-c', 'copy',
            '-movflags', '+faststart',
            '-y',
            finalPath,
          ]);
        } else if (hasAudio) {
          finalFilename = `${session.record.id}.m4a`;
          mimeType = 'audio/mp4';
          finalPath = path.join(this.recordingsDir, finalFilename);
          await runExec('ffmpeg', [
            '-hide_banner', '-loglevel', 'warning',
            '-i', session.audioFile,
            '-vn',
            '-c:a', 'copy',
            '-movflags', '+faststart',
            '-y',
            finalPath,
          ]);
        } else {
          finalFilename = `${session.record.id}.mp4`;
          mimeType = 'video/mp4';
          finalPath = path.join(this.recordingsDir, finalFilename);
          await runExec('ffmpeg', [
            '-hide_banner', '-loglevel', 'warning',
            '-i', mergedVideoFile,
            '-c:v', 'copy',
            '-movflags', '+faststart',
            '-y',
            finalPath,
          ]);
        }

        const [sizeBytes, probedDuration] = await Promise.all([
          fileSizeIfExists(finalPath),
          probeDurationSec(finalPath),
        ]);
        const wallDuration = Math.max(
          1,
          Math.round((new Date(session.record.endedAt).getTime() - new Date(session.record.startedAt).getTime()) / 1000)
        );

        session.record.status = 'ready';
        session.record.mode = hasVideo ? 'video_audio' : 'audio';
        session.record.hasVideo = hasVideo;
        session.record.filename = finalFilename;
        session.record.mimeType = mimeType;
        session.record.sizeBytes = sizeBytes;
        session.record.durationSec = probedDuration || wallDuration;
        session.record.errorMessage = '';
        session.record.updatedAt = new Date().toISOString();

        // Clean up temp artifacts
        const cleanupFiles = [session.audioFile, concatListPath, ...session.videoFiles];
        if (validVideoFiles.length > 1 && mergedVideoFile) cleanupFiles.push(mergedVideoFile);
        await Promise.all(cleanupFiles.map((f) => fsp.unlink(f).catch(() => {})));

        await this.upsertRecord(session.record);
        return { ...session.record };
      } catch (err) {
        session.record.status = 'failed';
        session.record.errorMessage = String(err?.message || 'Error al finalizar la grabación').slice(0, 500);
        session.record.updatedAt = new Date().toISOString();
        await this.upsertRecord(session.record).catch(() => {});
        throw err;
      } finally {
        this.activeSession = null;
        this.stoppingPromise = null;
        await this.emitUpdate();
      }
    })();

    return this.stoppingPromise;
  }

  async updateRecording(id, patch = {}) {
    const existing = await this.getById(id);
    if (!existing) throw new Error('Grabación no encontrada');

    const programasDoc = this.getProgramas();
    const updated = { ...existing };

    if (patch.title !== undefined) {
      const cleanTitle = String(patch.title || '').trim().slice(0, 160);
      if (!cleanTitle) throw new Error('El título no puede estar vacío');
      updated.title = cleanTitle;
    }

    if (patch.programId !== undefined) {
      const pid = String(patch.programId || '').trim();
      updated.programId = pid;
      if (pid && programasDoc?.programs) {
        const prog = programasDoc.programs.find((p) => p.id === pid);
        if (prog) {
          updated.programName = prog.name;
          updated.programImage = prog.image || '';
          if (patch.conductor === undefined && !updated.conductor && prog.conductor) {
            updated.conductor = prog.conductor;
          }
        }
      } else if (!pid) {
        updated.programName = String(patch.programName || '').trim();
        updated.programImage = '';
      }
    }

    if (patch.programName !== undefined) {
      updated.programName = String(patch.programName || '').trim().slice(0, 160);
    }
    if (patch.conductor !== undefined) {
      updated.conductor = String(patch.conductor || '').trim().slice(0, 120);
    }
    if (patch.notes !== undefined) {
      updated.notes = String(patch.notes || '').trim().slice(0, 2000);
    }
    if (patch.tags !== undefined) {
      updated.tags = normalizeTags(patch.tags);
    }

    updated.updatedAt = new Date().toISOString();
    await this.upsertRecord(updated);

    if (this.activeSession && this.activeSession.record.id === id) {
      Object.assign(this.activeSession.record, updated);
    }

    await this.emitUpdate();
    return updated;
  }

  async deleteRecording(id) {
    if (this.activeSession && this.activeSession.record.id === id) {
      throw new Error('No puedes eliminar una grabación mientras está activa. Detén la grabación primero.');
    }
    const existing = await this.getById(id);
    if (!existing) throw new Error('Grabación no encontrada');

    if (existing.filename) {
      const filePath = this.resolveRecordingPath(existing.filename);
      if (filePath) {
        await fsp.unlink(filePath).catch(() => {});
      }
    }

    if (this.pool) {
      await this.pool.query('DELETE FROM recordings WHERE id=$1', [id]);
    } else {
      this.memoryRecords.delete(id);
    }

    await this.emitUpdate();
    return { deleted: true, id };
  }

  resolveRecordingPath(filename) {
    if (!filename || typeof filename !== 'string') return null;
    const base = path.basename(filename);
    if (base !== filename || base.startsWith('.')) return null;
    const full = path.join(this.recordingsDir, base);
    if (!full.startsWith(path.resolve(this.recordingsDir) + path.sep)) return null;
    if (!fs.existsSync(full)) return null;
    return full;
  }
}

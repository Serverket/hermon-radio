#!/usr/bin/env node
/**
 * Live public HTTPS E2E contract check for the Radio Hermón WHIP + WHEP video pipeline.
 * Runs against the live domain (never prints secrets) to catch Nginx precedence/CORS,
 * read-only `/watch/` security, or `/overlay` secret-leak regressions immediately.
 *
 * Usage:
 *   npm run test:video-live
 *   RECORDING_WHIP_PUBLISH_BASE=https://hermon-radio.duckdns.org/whip/<key> npm run test:video-live
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dir, '..');

function readEnvValue(filePath, key) {
  if (!fs.existsSync(filePath)) return '';
  try {
    const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(new RegExp(`^\\s*${key}\\s*=\\s*(.+?)\\s*$`));
      if (m?.[1]) return m[1].replace(/^['"]|['"]$/g, '').trim();
    }
  } catch {
    return '';
  }
  return '';
}

const ORIGIN = (process.env.VIDEO_CHECK_ORIGIN || 'https://hermon-radio.duckdns.org').replace(/\/$/, '');
const STREAM_ID = (process.env.VIDEO_CHECK_STREAM_ID || 'radiohermon_live').replace(/[^a-zA-Z0-9_-]/g, '');
const ENV_FILE = path.join(ROOT, 'backend', '.env');
const WHIP_PUBLIC_BASE = (
  process.env.WHIP_PUBLIC_BASE || readEnvValue(ENV_FILE, 'WHIP_PUBLIC_BASE')
).replace(/\/$/, '');
const WHIP_INGEST_KEY = (
  process.env.WHIP_INGEST_KEY || readEnvValue(ENV_FILE, 'WHIP_INGEST_KEY')
).trim();
const WHIP_BASE = (
  process.env.RECORDING_WHIP_PUBLISH_BASE ||
  readEnvValue(ENV_FILE, 'RECORDING_WHIP_PUBLISH_BASE') ||
  (WHIP_PUBLIC_BASE && WHIP_INGEST_KEY ? `${WHIP_PUBLIC_BASE}/${WHIP_INGEST_KEY}` : '')
).replace(/\/$/, '');

const checks = [];
async function check(name, fn) {
  try {
    const detail = await fn();
    checks.push({ name, ok: true, detail });
    console.log(`  ✓ ${name}${detail ? ` (${detail})` : ''}`);
  } catch (err) {
    checks.push({ name, ok: false, error: err.message });
    console.error(`  ✗ ${name}: ${err.message}`);
  }
}

console.log(`\n🔎 Live HTTPS Video Pipeline Check → ${ORIGIN} (stream: ${STREAM_ID})\n`);

// 1. Backend /health
await check('GET /health returns status ok', async () => {
  const res = await fetch(`${ORIGIN}/health`);
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (data?.status !== 'ok') throw new Error(`Unexpected payload: ${JSON.stringify(data)}`);
  return `clients=${data.clients ?? 0}`;
});

// 2. Public /overlay must NEVER leak /whip/ credentials
await check('GET /overlay is healthy and contains zero /whip/ secret URLs', async () => {
  const res = await fetch(`${ORIGIN}/overlay`);
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  const raw = await res.text();
  if (/\/whip\//i.test(raw)) throw new Error('SECURITY: /overlay payload contains a /whip/ URL!');
  const data = JSON.parse(raw);
  return `visible=${Boolean(data.visible)} type=${data.type || 'none'}`;
});

// 3. Unauthorized WHIP key must be blocked with 403
await check('OPTIONS /whip/<invalid_key>/<stream>/whip returns 403', async () => {
  const res = await fetch(`${ORIGIN}/whip/invalid_probe_key_000/${STREAM_ID}/whip`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://vdo.ninja',
      'Access-Control-Request-Method': 'POST',
    },
  });
  if (res.status !== 403) throw new Error(`Expected HTTP 403, got HTTP ${res.status}`);
  return 'HTTP 403';
});

// 4. Authenticated WHIP CORS preflight (runs automatically when RECORDING_WHIP_PUBLISH_BASE is available)
if (WHIP_BASE) {
  await check('OPTIONS <whipPublishBase>/<stream>/whip returns 204/200 with vdo.ninja CORS', async () => {
    const res = await fetch(`${WHIP_BASE}/${STREAM_ID}/whip`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://vdo.ninja',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type',
      },
    });
    if (res.status !== 204 && res.status !== 200) {
      throw new Error(`Expected HTTP 204/200, got HTTP ${res.status} (Nginx ^~ precedence bug?)`);
    }
    const acao = res.headers.get('access-control-allow-origin') || '';
    if (acao !== 'https://vdo.ninja' && acao !== '*') {
      throw new Error(`Missing/invalid Access-Control-Allow-Origin: "${acao}"`);
    }
    return `HTTP ${res.status}, ACAO=${acao}`;
  });
} else {
  console.log('  ↷ Skipping authenticated WHIP preflight (set RECORDING_WHIP_PUBLISH_BASE to include it)');
}

// 5. Public /watch/<stream>/whip MUST be rejected on BOTH OPTIONS and POST (read-only security)
await check('OPTIONS & POST /watch/<stream>/whip are blocked (read-only viewer)', async () => {
  const [optRes, postRes] = await Promise.all([
    fetch(`${ORIGIN}/watch/${STREAM_ID}/whip`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://vdo.ninja' },
    }),
    fetch(`${ORIGIN}/watch/${STREAM_ID}/whip`, {
      method: 'POST',
      headers: { Origin: 'https://vdo.ninja', 'Content-Type': 'application/sdp' },
      body: 'v=0',
    }),
  ]);
  if (optRes.status !== 404 && optRes.status !== 403) {
    throw new Error(`SECURITY: OPTIONS /watch/${STREAM_ID}/whip returned HTTP ${optRes.status} instead of 404/403!`);
  }
  if (postRes.status !== 404 && postRes.status !== 403) {
    throw new Error(`SECURITY: POST /watch/${STREAM_ID}/whip returned HTTP ${postRes.status} instead of 404/403!`);
  }
  return `OPTIONS=${optRes.status}, POST=${postRes.status}`;
});

// 6. Public /watch/<stream>/ serves MediaMTX WHEP player HTML
await check('GET /watch/<stream>/ serves MediaMTX WHEP player HTML', async () => {
  const res = await fetch(`${ORIGIN}/watch/${STREAM_ID}/`);
  if (res.status !== 200) throw new Error(`Expected HTTP 200, got HTTP ${res.status}`);
  const html = await res.text();
  if (!html.includes('reader.js') || !html.includes('<video')) {
    throw new Error('Response does not look like MediaMTX WHEP player HTML');
  }
  return `HTTP 200 (${html.length} bytes)`;
});

// 7. Public /watch/<stream>/reader.js serves JS asset
await check('GET /watch/<stream>/reader.js serves MediaMTX WebRTC reader script', async () => {
  const res = await fetch(`${ORIGIN}/watch/${STREAM_ID}/reader.js`);
  if (res.status !== 200) throw new Error(`Expected HTTP 200, got HTTP ${res.status}`);
  const js = await res.text();
  if (!js.includes('RTCPeerConnection')) {
    throw new Error('reader.js missing RTCPeerConnection');
  }
  return `HTTP 200 (${js.length} bytes)`;
});

// 8. Public WHEP CORS preflight from https://www.radiohermonfm.com works cleanly for native WhepLivePlayer
await check('OPTIONS /watch/<stream>/whep allows CORS from radiohermonfm.com', async () => {
  const res = await fetch(`${ORIGIN}/watch/${STREAM_ID}/whep`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://www.radiohermonfm.com',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type',
    },
  });
  if (res.status !== 204 && res.status !== 200) {
    throw new Error(`Expected HTTP 204/200, got HTTP ${res.status}`);
  }
  const acao = res.headers.get('access-control-allow-origin') || '';
  if (acao !== 'https://www.radiohermonfm.com' && acao !== '*') {
    throw new Error(`Missing/invalid WHEP ACAO header: "${acao}"`);
  }
  return `HTTP ${res.status}, ACAO=${acao}`;
});

const failed = checks.filter((c) => !c.ok);
console.log('');
if (failed.length > 0) {
  console.error(`❌ ${failed.length}/${checks.length} live video checks failed.\n`);
  process.exit(1);
}
console.log(`✅ All ${checks.length}/${checks.length} live HTTPS video checks passed.\n`);

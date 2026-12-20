import { getOverlayDeviceId } from './overlayClient';

const REQUEST_TIMEOUT_MS = 25000;

function encodeBasicAuth(user, pass) {
  const raw = `${user}:${pass}`;
  try {
    const bytes = new TextEncoder().encode(raw);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return `Basic ${btoa(binary)}`;
  } catch {
    return `Basic ${btoa(raw)}`;
  }
}

async function adminFetch(baseUrl, creds, path, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs || REQUEST_TIMEOUT_MS);
  const headers = { ...(options.headers || {}) };
  if (creds?.user && creds?.pass) {
    headers.Authorization = encodeBasicAuth(creds.user, creds.pass);
  }
  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, '')}${path}`, {
      ...options,
      headers,
      signal: controller.signal,
      cache: 'no-store',
    });
    if (res.status === 401 || res.status === 403) throw new Error('unauthorized');
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error en el servicio de grabaciones');
    return data;
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Tiempo de espera agotado con el servidor de grabaciones.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function getRecordings(baseUrl, creds) {
  return adminFetch(baseUrl, creds, '/recordings', { method: 'GET' });
}

export function startRecording(baseUrl, creds, payload = {}) {
  return adminFetch(baseUrl, creds, '/recordings/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...payload,
      deviceId: getOverlayDeviceId(),
    }),
  });
}

export function stopRecording(baseUrl, creds) {
  return adminFetch(baseUrl, creds, '/recordings/stop', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    timeoutMs: 60000,
    body: JSON.stringify({ deviceId: getOverlayDeviceId() }),
  });
}

export function updateRecording(baseUrl, creds, id, patch) {
  return adminFetch(baseUrl, creds, `/recordings/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch || {}),
  });
}

export function deleteRecording(baseUrl, creds, id) {
  return adminFetch(baseUrl, creds, `/recordings/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function requestDownloadUrl(baseUrl, creds, id) {
  const clean = baseUrl.replace(/\/$/, '');
  const data = await adminFetch(clean, creds, `/recordings/${encodeURIComponent(id)}/download-token`, {
    method: 'POST',
  });
  return {
    url: `${clean}${data.url}`,
    downloadName: data.downloadName || 'grabacion',
  };
}

/**
 * Authenticated SSE subscription for live recording state & library sync across admin devices.
 */
export function subscribeRecordings(baseUrl, creds, onData) {
  if (!baseUrl || !creds?.user || !creds?.pass) return () => {};
  const clean = baseUrl.replace(/\/$/, '');
  let closed = false;
  let es = null;
  let pollTimer = null;

  const refresh = () =>
    getRecordings(clean, creds)
      .then((snap) => {
        if (!closed) onData(snap);
      })
      .catch(() => {
        // Silent retry on transient network error
      });

  refresh();

  adminFetch(clean, creds, '/recordings/stream-token', { method: 'POST' })
    .then(({ token }) => {
      if (closed || !token || typeof EventSource === 'undefined') return;
      es = new EventSource(`${clean}/recordings/stream?token=${encodeURIComponent(token)}`);
      es.onmessage = (evt) => {
        try {
          if (!closed) onData(JSON.parse(evt.data));
        } catch {
          // Ignore malformed SSE payload
        }
      };
      es.onerror = () => {
        // Periodic fallback refresh handles reconnect gaps
      };
    })
    .catch(() => {
      // Fallback polling below keeps state fresh
    });

  pollTimer = setInterval(() => {
    if (!es || es.readyState !== 1) {
      refresh();
    }
  }, 15000);

  return () => {
    closed = true;
    clearInterval(pollTimer);
    es?.close();
  };
}

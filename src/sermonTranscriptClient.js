// Public listener & admin API client for Live Sermon Pastoral Transcription (Together AI)

function cleanBase(baseUrl) {
  return String(baseUrl || '').replace(/\/$/, '');
}

function authHeader(creds) {
  const token = btoa(`${creds.user}:${creds.pass}`);
  return { Authorization: `Basic ${token}` };
}

export async function fetchSermonTranscript(baseUrl) {
  const res = await fetch(`${cleanBase(baseUrl)}/sermon-transcript`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function fetchSermonTranscriptById(baseUrl, id) {
  const res = await fetch(`${cleanBase(baseUrl)}/sermon-transcript/${encodeURIComponent(id)}`, {
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export function subscribeSermonTranscript(baseUrl, onMessage, onError) {
  if (!baseUrl) return () => {};
  const url = `${cleanBase(baseUrl)}/sermon-transcript/stream`;
  let es = null;
  let closed = false;
  let retryMs = 1500;
  let retryTimer = null;

  const connect = () => {
    if (closed) return;
    try {
      es = new EventSource(url);
      es.onmessage = (evt) => {
        retryMs = 1500;
        try {
          const data = JSON.parse(evt.data);
          onMessage?.(data);
        } catch {
          // Ignore malformed SSE event
        }
      };
      es.onerror = (err) => {
        onError?.(err);
        try { es?.close(); } catch { /* ignore */ }
        es = null;
        if (!closed) {
          retryTimer = setTimeout(connect, retryMs);
          retryMs = Math.min(retryMs * 1.6, 15000);
        }
      };
    } catch (err) {
      onError?.(err);
    }
  };

  connect();

  return () => {
    closed = true;
    if (retryTimer) clearTimeout(retryTimer);
    try { es?.close(); } catch { /* ignore */ }
  };
}

export async function startSermonTranscript(baseUrl, creds, payload = {}) {
  const res = await fetch(`${cleanBase(baseUrl)}/sermon-transcript/start`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(creds),
    },
    body: JSON.stringify(payload),
  });
  if (res.status === 401 || res.status === 403) throw new Error('unauthorized');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export async function stopSermonTranscript(baseUrl, creds) {
  const res = await fetch(`${cleanBase(baseUrl)}/sermon-transcript/stop`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeader(creds),
    },
  });
  if (res.status === 401 || res.status === 403) throw new Error('unauthorized');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export async function deleteSermonTranscript(baseUrl, creds, id) {
  const res = await fetch(`${cleanBase(baseUrl)}/sermon-transcript/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeader(creds),
  });
  if (res.status === 401 || res.status === 403) throw new Error('unauthorized');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

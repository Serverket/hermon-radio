const DEVICE_ID_KEY = 'hermon-admin-device-id';

export function getOverlayDeviceId() {
  try {
    let existing = sessionStorage.getItem(DEVICE_ID_KEY);
    if (!existing) {
      existing = `dev-${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem(DEVICE_ID_KEY, existing);
    }
    return existing;
  } catch {
    return 'dev-web';
  }
}

export function subscribeOverlay(baseUrl, onData) {
  if (!baseUrl) return () => { };
  const cleanUrl = baseUrl.replace(/\/$/, '');

  // 1. SSE Connection (Real-time)
  const sseUrl = `${cleanUrl}/overlay/stream`;
  const es = new EventSource(sseUrl, { withCredentials: false });
  es.onopen = () => { /* connected */ };
  es.onmessage = (evt) => {
    try {
      onData(JSON.parse(evt.data));
    } catch {
      // Ignore malformed SSE payload
    }
  };
  es.onerror = () => {
    // Polling fallback handles transient SSE errors
  };

  // 2. Polling Fallback (Guarantees delivery every 3s if SSE fails/blocks)
  // This ensures everyone gets updates eventually, even on restrictive networks.
  const intervalId = setInterval(async () => {
    try {
      const res = await fetch(`${cleanUrl}/overlay`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        onData(data);
      }
    } catch {
      // Silent fail on polling error to avoid log spam
    }
  }, 3000);

  return () => {
    es.close();
    clearInterval(intervalId);
  };
}

const REQUEST_TIMEOUT_MS = 15000;

function encodeBasicAuth(user, pass) {
  const raw = `${user}:${pass}`;
  try {
    const bytes = new TextEncoder().encode(raw);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return 'Basic ' + btoa(binary);
  } catch {
    return 'Basic ' + btoa(raw);
  }
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Tiempo de espera agotado. Comprueba tu conexión.');
    }
    throw new Error('No se pudo conectar con el servidor. Comprueba tu conexión.');
  } finally {
    clearTimeout(timer);
  }
}

export async function getOverlay(baseUrl) {
  const url = `${baseUrl.replace(/\/$/, '')}/overlay`;
  const res = await fetchWithTimeout(url, { method: 'GET', cache: 'no-store' });
  if (!res.ok) throw new Error('No se pudo obtener el estado de transmisión');
  return res.json();
}

export async function authCheck(baseUrl, creds) {
  const url = `${baseUrl.replace(/\/$/, '')}/overlay/auth-check`;
  const headers = {};
  if (creds?.user && creds?.pass) {
    headers['Authorization'] = encodeBasicAuth(creds.user, creds.pass);
  }
  const res = await fetchWithTimeout(url, { method: 'GET', headers });
  if (res.status === 204) return true;
  if (res.status === 401 || res.status === 403) throw new Error('unauthorized');
  throw new Error('auth-check-failed');
}

export async function putOverlay(baseUrl, creds, payload) {
  const url = `${baseUrl.replace(/\/$/, '')}/overlay`;
  const headers = { 'Content-Type': 'application/json' };
  if (creds?.user && creds?.pass) {
    headers['Authorization'] = encodeBasicAuth(creds.user, creds.pass);
  }
  const res = await fetchWithTimeout(url, { method: 'PUT', headers, body: JSON.stringify(payload) });
  if (res.status === 401 || res.status === 403) throw new Error('unauthorized');
  if (!res.ok) throw new Error('Error al actualizar la transmisión');
  return res.json();
}

export async function postOverlayAction(baseUrl, creds, action, payload = {}) {
  const url = `${baseUrl.replace(/\/$/, '')}/overlay/action`;
  const headers = { 'Content-Type': 'application/json' };
  if (creds?.user && creds?.pass) {
    headers['Authorization'] = encodeBasicAuth(creds.user, creds.pass);
  }
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      action,
      payload,
      deviceId: getOverlayDeviceId(),
    }),
  });
  if (res.status === 401 || res.status === 403) throw new Error('unauthorized');
  if (!res.ok) {
    let msg = 'Error al actualizar la transmisión';
    try {
      const errBody = await res.json();
      if (errBody?.error) msg = errBody.error;
    } catch {
      // Ignore parse error
    }
    throw new Error(msg);
  }
  return res.json();
}

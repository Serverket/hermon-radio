/**
 * Minimal, zero-dependency WebRTC WHIP (publish) and WHEP (subscribe) helpers
 * designed for Contabo's MediaMTX (`/whip/<key>/<stream>/whip` & `/watch/<stream>/whep`).
 */

const DEFAULT_ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];

function waitForIceGatheringComplete(pc, timeoutMs = 2000) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', onChange);
      resolve();
    };
    const onChange = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    const timer = setTimeout(finish, timeoutMs);
    pc.addEventListener('icegatheringstatechange', onChange);
  });
}

/**
 * Publishes a local MediaStream (camera+mic or mic-only) to a MediaMTX WHIP endpoint.
 * Supports seamless mid-broadcast `replaceTrack` for hot-swapping camera/mic devices.
 */
export async function createWhipPublisher({ endpointUrl, stream, onStateChange }) {
  if (!endpointUrl) throw new Error('Falta URL de publicación WHIP');
  if (!stream) throw new Error('No hay señal local de cámara o micrófono');

  const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
  let resourceUrl = '';
  let closed = false;

  const notify = (state) => {
    if (!closed) onStateChange?.(state);
  };

  pc.addEventListener('connectionstatechange', () => {
    notify(pc.connectionState);
  });

  const senders = { video: null, audio: null };
  for (const track of stream.getTracks()) {
    const sender = pc.addTrack(track, stream);
    if (track.kind === 'video') senders.video = sender;
    if (track.kind === 'audio') senders.audio = sender;
  }

  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  await waitForIceGatheringComplete(pc, 2000);

  const res = await fetch(endpointUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/sdp' },
    body: pc.localDescription?.sdp || offer.sdp,
  });

  if (!res.ok) {
    pc.close();
    throw new Error(`WHIP rechazado (HTTP ${res.status})`);
  }

  const location = res.headers.get('location') || '';
  if (location) {
    try {
      resourceUrl = new URL(location, endpointUrl).toString();
    } catch {
      resourceUrl = '';
    }
  }

  const answerSdp = await res.text();
  await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });
  notify(pc.connectionState || 'connected');

  return {
    pc,
    async replaceTrack(kind, nextTrack) {
      if (closed) return false;
      const sender = senders[kind];
      if (!sender) return false;
      await sender.replaceTrack(nextTrack || null);
      return true;
    },
    async close() {
      if (closed) return;
      closed = true;
      try {
        pc.close();
      } catch {
        // Ignore close error
      }
      if (resourceUrl) {
        try {
          await fetch(resourceUrl, { method: 'DELETE' });
        } catch {
          // Best-effort WHIP teardown
        }
      }
    },
  };
}

/**
 * Derives the MediaMTX WHEP SDP endpoint (`/watch/<streamId>/whep`) from a `/watch/<streamId>/` viewer URL.
 * Returns empty string for non-WHEP URLs (e.g., external `vdo.ninja/?view=...`).
 */
export function resolveWhepEndpointFromWatchUrl(rawUrl = '') {
  if (!rawUrl) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
    const match = u.pathname.match(/^\/watch\/([a-zA-Z0-9_-]+)\/?$/);
    if (!match?.[1]) return '';
    return `${u.origin}/watch/${encodeURIComponent(match[1])}/whep`;
  } catch {
    return '';
  }
}

/**
 * Subscribes to a MediaMTX WHEP stream and delivers a live MediaStream (audio + optional video).
 */
export async function createWhepSubscriber({ endpointUrl, onStream, onStateChange }) {
  if (!endpointUrl) throw new Error('Falta URL WHEP');

  const pc = new RTCPeerConnection({ iceServers: DEFAULT_ICE_SERVERS });
  const remoteStream = new MediaStream();
  let resourceUrl = '';
  let closed = false;

  pc.addTransceiver('video', { direction: 'recvonly' });
  pc.addTransceiver('audio', { direction: 'recvonly' });

  pc.addEventListener('track', (ev) => {
    if (closed) return;
    if (ev.track && !remoteStream.getTracks().some((t) => t.id === ev.track.id)) {
      remoteStream.addTrack(ev.track);
    }
    onStream?.(remoteStream);
  });

  pc.addEventListener('connectionstatechange', () => {
    if (!closed) onStateChange?.(pc.connectionState);
  });

  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  await waitForIceGatheringComplete(pc, 2000);

  const res = await fetch(endpointUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/sdp' },
    body: pc.localDescription?.sdp || offer.sdp,
  });

  if (!res.ok) {
    pc.close();
    throw new Error(`WHEP HTTP ${res.status}`);
  }

  const location = res.headers.get('location') || '';
  if (location) {
    try {
      resourceUrl = new URL(location, endpointUrl).toString();
    } catch {
      resourceUrl = '';
    }
  }

  const answerSdp = await res.text();
  await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });

  return {
    pc,
    stream: remoteStream,
    async close() {
      if (closed) return;
      closed = true;
      try {
        pc.close();
      } catch {
        // Ignore
      }
      if (resourceUrl) {
        try {
          await fetch(resourceUrl, { method: 'DELETE' });
        } catch {
          // Best-effort WHEP teardown
        }
      }
    },
  };
}

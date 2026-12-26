import { isBibleOverlayText, parseScriptureOverlay } from './biblePassage.js';

export const DEFAULT_VDO_PUSH =
  'https://vdo.ninja/?webcam&quality=1&stereo=1&autostart&device=1&muted&codec=vp9&push=radiohermon_live';
export const DEFAULT_VDO_VIEW = 'https://vdo.ninja/?view=radiohermon_live&autoplay=1';
export const STUDIO_STREAM_ID = 'radiohermon_estudio';

export function isVideoOverlayType(type) {
  return type === 'vdoninja' || type === 'youtube';
}

const UNSAFE_PROTOCOL_RE = /^\s*(?:javascript|vbscript|file):/i;
const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpe?g|gif|webp|avif|bmp|ico);base64,/i;

export function extractIframeSrc(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (/^<iframe\b/i.test(trimmed)) {
    const match = trimmed.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    if (match?.[1]) return match[1].trim();
  }
  return trimmed;
}

export function isSafeMediaUrl(raw) {
  const clean = extractIframeSrc(raw);
  if (!clean || UNSAFE_PROTOCOL_RE.test(clean)) return false;
  if (clean.startsWith('/')) return clean.length > 1 && !clean.startsWith('//');
  if (SAFE_DATA_IMAGE_RE.test(clean)) return true;
  const candidate =
    !/^https?:\/\//i.test(clean) && !/\s/.test(clean) && /^[a-z0-9.-]+\.[a-z]{2,}(?:[:/?#]|$)/i.test(clean)
      ? `https://${clean}`
      : clean;
  try {
    const u = new URL(candidate);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    return Boolean(u.hostname && (u.hostname.includes('.') || u.hostname === 'localhost'));
  } catch {
    return false;
  }
}

export function extractYoutubeId(raw) {
  const clean = extractIframeSrc(raw);
  if (!clean) return '';
  const withProtocol = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
  try {
    const u = new URL(withProtocol);
    const host = u.hostname.toLowerCase();
    if (host === 'youtu.be' || host.endsWith('.youtu.be')) {
      return u.pathname.replace(/^\/+/, '').split('/')[0] || '';
    }
    if (host.includes('youtube.com') || host.includes('youtube-nocookie.com')) {
      const fromQuery = u.searchParams.get('v');
      if (fromQuery) return fromQuery.trim();
      const parts = u.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((seg) => seg === 'embed' || seg === 'live' || seg === 'shorts' || seg === 'v');
      if (markerIdx >= 0 && parts[markerIdx + 1]) return parts[markerIdx + 1].trim();
    }
  } catch {
    // Ignore parse error
  }
  return '';
}

export function buildYoutubeEmbedUrl(raw) {
  const clean = extractIframeSrc(raw);
  if (!clean) return '';
  const vid = extractYoutubeId(clean);
  if (vid) {
    return `https://www.youtube.com/embed/${encodeURIComponent(vid)}?autoplay=1&mute=0&controls=1&rel=0`;
  }
  const withProtocol = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
  try {
    const u = new URL(withProtocol);
    if (u.pathname.includes('/embed/')) {
      if (!u.searchParams.has('autoplay')) u.searchParams.set('autoplay', '1');
      return u.toString();
    }
    return withProtocol;
  } catch {
    return clean;
  }
}

export function isSameVdoStream(urlA, urlB) {
  if (!urlA || !urlB) return false;
  const pairA = resolveVdoPair(urlA);
  const pairB = resolveVdoPair(urlB);
  if (pairA.streamId && pairB.streamId) {
    return pairA.streamId === pairB.streamId;
  }
  return pairA.viewUrl === pairB.viewUrl;
}

/**
 * Given an optional custom VDO.ninja link (push URL, view URL, or iframe embed),
 * resolves the clean `pushUrl` (for the local camera publisher) and `viewUrl`
 * (for listeners). When left blank, uses Radio Hermón's default live channel.
 */
export function resolveVdoPair(customInput = '') {
  const clean = extractIframeSrc(customInput);
  if (!clean) {
    return {
      pushUrl: DEFAULT_VDO_PUSH,
      viewUrl: DEFAULT_VDO_VIEW,
      streamId: 'radiohermon_live',
      isCustomViewOnly: false,
    };
  }

  const withProtocol = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
  try {
    const u = new URL(withProtocol);
    const watchMatch = u.pathname.match(/^\/watch\/([a-zA-Z0-9_-]+)\/?$/);
    if (watchMatch?.[1]) {
      return {
        pushUrl: DEFAULT_VDO_PUSH.replace('push=radiohermon_live', `push=${encodeURIComponent(watchMatch[1])}`),
        viewUrl: u.toString(),
        streamId: watchMatch[1],
        isCustomViewOnly: false,
      };
    }
    if (u.hostname.includes('vdo.ninja') || u.hostname.includes('obs.ninja')) {
      const pushId = u.searchParams.get('push');
      const viewId = u.searchParams.get('view');

      if (pushId && !viewId) {
        const viewUrl = new URL(`${u.origin}${u.pathname}`);
        viewUrl.searchParams.set('view', pushId);
        viewUrl.searchParams.set('autoplay', '1');
        return {
          pushUrl: u.toString(),
          viewUrl: viewUrl.toString(),
          streamId: pushId,
          isCustomViewOnly: false,
        };
      }

      if (viewId) {
        if (!u.searchParams.has('autoplay')) u.searchParams.set('autoplay', '1');
        return {
          pushUrl: DEFAULT_VDO_PUSH,
          viewUrl: u.toString(),
          streamId: viewId,
          isCustomViewOnly: true,
        };
      }
    }
  } catch {
    // Fall back to direct link
  }

  return {
    pushUrl: withProtocol,
    viewUrl: withProtocol,
    streamId: '',
    isCustomViewOnly: false,
  };
}

/**
 * Appends a MediaMTX WHIP target (`&whipout=...`) to a VDO.ninja push URL.
 * NOTE: VDO.ninja switches into WHIP broadcast mode when `&whipout=` is present
 * and stops serving the standard P2P `?view=` room; always pair it with
 * `resolveWhipViewerUrl` (or `resolveLiveBroadcastPair`) for listeners.
 */
export function withWhipMirror(pushUrl, whipPublishBase = '', streamId = '') {
  const cleanPush = extractIframeSrc(pushUrl);
  const cleanBase = String(whipPublishBase || '').trim().replace(/\/$/, '');
  const cleanId = String(streamId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleanPush || !cleanBase || !cleanId) return cleanPush;
  try {
    const u = new URL(/^https?:\/\//i.test(cleanPush) ? cleanPush : `https://${cleanPush}`);
    if (!u.hostname.includes('vdo.ninja') && !u.hostname.includes('obs.ninja')) return cleanPush;
    if (!u.searchParams.has('whipout')) {
      u.searchParams.set('whipout', `${cleanBase}/${encodeURIComponent(cleanId)}/whip`);
    }
    return u.toString();
  } catch {
    return cleanPush;
  }
}

/**
 * Derives the public read-only MediaMTX WHEP viewer URL (`/watch/<streamId>/`)
 * corresponding to an authenticated WHIP publish base (`https://<host>/whip/<key>`).
 * Because VDO.ninja `&whipout=` routes exclusively to WHIP (bypassing P2P `?view=`),
 * listeners must watch through the MediaMTX WHEP viewer whenever WHIP publishing is active.
 */
export function resolveWhipViewerUrl(whipPublishBase = '', streamId = '') {
  const cleanBase = String(whipPublishBase || '').trim();
  const cleanId = String(streamId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleanBase || !cleanId) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(cleanBase) ? cleanBase : `https://${cleanBase}`);
    return `${u.origin}/watch/${encodeURIComponent(cleanId)}/?muted=1&autoplay=1&playsinline=1`;
  } catch {
    return '';
  }
}

/**
 * Single source of truth for pairing the studio camera publisher URL (`pushUrl`)
 * with the public listener viewer URL (`viewUrl`).
 * Guarantees that whenever WHIP publishing (`&whipout=`) is attached to the camera,
 * listeners are routed to the public read-only `/watch/<streamId>/` WHEP viewer
 * instead of an empty VDO.ninja P2P `?view=` room — and never leaks the WHIP key.
 */
export function resolveLiveBroadcastPair(customInput = '', whipPublishBase = '') {
  const basePair = resolveVdoPair(customInput);
  const canUseWhip = Boolean(!basePair.isCustomViewOnly && String(whipPublishBase || '').trim() && basePair.streamId);
  if (!canUseWhip) {
    return {
      ...basePair,
      usesWhip: false,
    };
  }

  const pushUrl = withWhipMirror(basePair.pushUrl, whipPublishBase, basePair.streamId);
  const whipAttached = pushUrl.includes('whipout=');
  const whipViewerUrl = whipAttached ? resolveWhipViewerUrl(whipPublishBase, basePair.streamId) : '';

  return {
    ...basePair,
    pushUrl,
    viewUrl: whipViewerUrl || basePair.viewUrl,
    usesWhip: Boolean(whipAttached && whipViewerUrl),
  };
}

/**
 * Human-readable short summary of what is currently configured/live on an overlay state.
 */
export function getOverlayDisplayLabel(overlay) {
  if (!overlay) return 'Sin transmisión';

  if (overlay.type === 'vdoninja') {
    const clean = extractIframeSrc(overlay.url);
    try {
      const u = new URL(/^https?:\/\//i.test(clean) ? clean : `https://${clean}`);
      const watchMatch = u.pathname.match(/^\/watch\/([a-zA-Z0-9_-]+)\/?$/);
      const id = watchMatch?.[1] || u.searchParams.get('view') || u.searchParams.get('push') || u.searchParams.get('room');
      if (id) return `Video en vivo · ${id}`;
    } catch {
      // Fallback below
    }
    return 'Video en vivo';
  }

  if (overlay.type === 'youtube') {
    const vid = extractYoutubeId(overlay.url);
    if (vid) return `YouTube · ${vid}`;
    return 'Video YouTube';
  }

  if (overlay.type === 'image') {
    if (overlay.title && !/^bible(?::|$)/i.test(overlay.title.trim())) {
      return `Imagen · ${overlay.title.trim().slice(0, 26)}`;
    }
    try {
      const u = new URL(overlay.url);
      const seg = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
      if (seg) return `Imagen · ${seg.slice(0, 26)}`;
    } catch {
      // Fallback below
    }
    return 'Imagen';
  }

  if (overlay.type === 'text') {
    if (isBibleOverlayText(overlay.text, overlay.title)) {
      const parsed = parseScriptureOverlay(overlay.text, overlay.title);
      if (parsed?.reference) return `Biblia · ${parsed.reference}`;
      return 'Pasaje bíblico';
    }
    const firstLine = String(overlay.text || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean);
    if (firstLine) {
      return firstLine.length > 30 ? `Texto · ${firstLine.slice(0, 29)}…` : `Texto · ${firstLine}`;
    }
    return 'Comunicado';
  }

  return 'Transmisión especial';
}

/**
 * Builds muted, safe preview metadata for any entry in `liveOverlay.recentSources`
 * so operators can visually inspect a source (desktop hover popup or mobile expandable)
 * without triggering audio or altering the active broadcast.
 */
export function getRecentSourcePreviewMeta(source) {
  if (!source || typeof source !== 'object') {
    return { kind: 'empty', badge: 'Fuente', muted: true };
  }

  const cleanUrl = extractIframeSrc(source.url);
  const positionLabel = source.position === 'fullscreen' ? 'Completa' : 'Integrado';

  if (source.type === 'image') {
    return {
      kind: 'image',
      badge: 'Imagen',
      imageUrl: cleanUrl,
      fit: source.fit === 'cover' ? 'cover' : 'contain',
      captionText: typeof source.text === 'string' ? source.text.trim() : '',
      bgColor: source.bgColor || '#1f2937',
      textColor: source.textColor || '#ffffff',
      positionLabel,
      muted: true,
    };
  }

  if (source.type === 'youtube') {
    const videoId = extractYoutubeId(cleanUrl);
    const baseEmbed = buildYoutubeEmbedUrl(cleanUrl);
    let mutedEmbedUrl = baseEmbed;
    if (baseEmbed) {
      try {
        const u = new URL(baseEmbed);
        u.searchParams.set('mute', '1');
        u.searchParams.set('autoplay', '1');
        mutedEmbedUrl = u.toString();
      } catch {
        // Keep baseEmbed
      }
    }
    return {
      kind: 'youtube',
      badge: 'YouTube',
      videoId,
      thumbnailUrl: videoId ? `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg` : '',
      embedUrl: mutedEmbedUrl,
      positionLabel,
      muted: true,
    };
  }

  if (source.type === 'vdoninja') {
    const pair = resolveVdoPair(cleanUrl);
    let iframeUrl = cleanUrl;
    let protocol = 'VDO.ninja';
    try {
      const u = new URL(/^https?:\/\//i.test(cleanUrl) ? cleanUrl : `https://${cleanUrl}`);
      if (/^\/watch\/[a-zA-Z0-9_-]+\/?$/.test(u.pathname)) {
        protocol = 'WHEP';
        u.searchParams.set('muted', '1');
        u.searchParams.set('autoplay', '1');
        u.searchParams.set('playsinline', '1');
        iframeUrl = u.toString();
      } else if (u.hostname.includes('vdo.ninja') || u.hostname.includes('obs.ninja')) {
        u.searchParams.set('mute', '1');
        u.searchParams.set('muted', '1');
        u.searchParams.set('autoplay', '1');
        iframeUrl = u.toString();
      }
    } catch {
      // Keep cleanUrl
    }
    return {
      kind: 'live',
      badge: `En Vivo · ${protocol}`,
      protocol,
      streamId: pair.streamId || '',
      iframeUrl,
      positionLabel,
      muted: true,
    };
  }

  return {
    kind: 'link',
    badge: 'Fuente',
    url: cleanUrl,
    positionLabel,
    muted: true,
  };
}

export function formatRelativeSavedTime(isoString, nowMs = Date.now()) {
  if (!isoString) return '';
  const ts = new Date(isoString).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 45) return 'Justo ahora';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Hace ${diffHr} h`;
  const diffDays = Math.floor(diffHr / 24);
  return `Hace ${diffDays} d`;
}

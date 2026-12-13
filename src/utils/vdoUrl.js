import { isBibleOverlayText, parseScriptureOverlay } from './biblePassage';

export const DEFAULT_VDO_PUSH =
  'https://vdo.ninja/?webcam&quality=1&stereo=1&autostart&device=1&muted&codec=vp9&push=radiohermon_live';
export const DEFAULT_VDO_VIEW = 'https://vdo.ninja/?view=radiohermon_live&autoplay=1';

export function isVideoOverlayType(type) {
  return type === 'vdoninja' || type === 'youtube';
}

export function extractIframeSrc(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (trimmed.startsWith('<iframe') && trimmed.includes('src="')) {
    const match = trimmed.match(/src="([^"]+)"/);
    if (match?.[1]) return match[1].trim();
  }
  return trimmed;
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
 * Human-readable short summary of what is currently configured/live on an overlay state.
 */
export function getOverlayDisplayLabel(overlay) {
  if (!overlay) return 'Sin transmisión';

  if (overlay.type === 'vdoninja') {
    const clean = extractIframeSrc(overlay.url);
    try {
      const u = new URL(/^https?:\/\//i.test(clean) ? clean : `https://${clean}`);
      const id = u.searchParams.get('view') || u.searchParams.get('push') || u.searchParams.get('room');
      if (id) return `Video en vivo · ${id}`;
    } catch {
      // Fallback below
    }
    return 'Video en vivo';
  }

  if (overlay.type === 'youtube') {
    const clean = extractIframeSrc(overlay.url);
    try {
      const u = new URL(/^https?:\/\//i.test(clean) ? clean : `https://${clean}`);
      const vid =
        u.hostname === 'youtu.be'
          ? u.pathname.replace(/^\/+/, '').split('/')[0]
          : u.searchParams.get('v') || u.pathname.split('/embed/')[1]?.split('/')[0];
      if (vid) return `YouTube · ${vid}`;
    } catch {
      // Fallback below
    }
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

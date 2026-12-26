const ALLOWED_TYPES = ['image', 'youtube', 'text', 'vdoninja', 'twitch', 'custom'];
const MEDIA_TYPES = new Set(['image', 'youtube', 'vdoninja', 'twitch', 'custom']);
const VIDEO_TYPES = new Set(['vdoninja', 'youtube']);
const ALLOWED_POSITIONS = ['inline', 'fullscreen'];
const ALLOWED_FITS = ['contain', 'cover'];
const ALLOWED_AUDIO_SOURCES = ['radio', 'studio'];
const MAX_RECENT_SOURCES = 5;
const UNSAFE_PROTOCOL_RE = /^\s*(?:javascript|vbscript|file):/i;
const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpe?g|gif|webp|avif|bmp|ico);base64,/i;

const DEFAULT_CAPTION = {
  visible: false,
  text: '',
  title: '',
  bgColor: '#fbf5e6',
  textColor: '#261d10',
};

export function isVideoType(type) {
  return VIDEO_TYPES.has(type);
}

export function isMediaType(type) {
  return MEDIA_TYPES.has(type);
}

export function hasRenderableContent(state) {
  if (!state || typeof state !== 'object') return false;
  if (state.type === 'text') return Boolean(typeof state.text === 'string' && state.text.trim());
  return Boolean(typeof state.url === 'string' && state.url.trim());
}

function stableSourceId(type, url) {
  const input = `${type}:${String(url || '').trim()}`;
  let hash = 5381;
  for (let i = 0; i < input.length; i += 1) {
    hash = ((hash << 5) + hash + input.charCodeAt(i)) >>> 0;
  }
  return `${type}_${hash.toString(36)}`;
}

export function normalizeUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  let val = rawUrl.trim();
  if (!val) return '';

  if (/^<iframe\b/i.test(val)) {
    const match = val.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    if (match?.[1]) val = match[1].trim();
  }

  if (UNSAFE_PROTOCOL_RE.test(val)) return '';
  if (/^data:/i.test(val) && !SAFE_DATA_IMAGE_RE.test(val)) return '';

  if (
    !val.startsWith('/') &&
    !/^https?:\/\//i.test(val) &&
    !SAFE_DATA_IMAGE_RE.test(val) &&
    !/\s/.test(val) &&
    /^[a-z0-9.-]+\.[a-z]{2,}(?:[:/?#]|$)/i.test(val)
  ) {
    val = `https://${val}`;
  }

  return val;
}

export function isValidMediaUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  const val = url.trim();
  if (UNSAFE_PROTOCOL_RE.test(val)) return false;
  if (val.startsWith('/')) return val.length > 1 && !val.startsWith('//');
  if (SAFE_DATA_IMAGE_RE.test(val)) return true;
  try {
    const u = new URL(val);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    return Boolean(u.hostname && (u.hostname.includes('.') || u.hostname === 'localhost'));
  } catch {
    return false;
  }
}

export function extractYoutubeId(rawUrl) {
  const clean = normalizeUrl(rawUrl);
  if (!clean) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(clean) ? clean : `https://${clean}`);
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

export function normalizeMediaUrl(type, rawUrl) {
  const clean = normalizeUrl(rawUrl);
  if (!clean) return '';
  if (type === 'vdoninja') {
    try {
      const u = new URL(/^https?:\/\//i.test(clean) ? clean : `https://${clean}`);
      // Never persist or expose authenticated `/whip/<key>/<streamId>/whip` publish URLs to listeners.
      const whipPathMatch = u.pathname.match(/^\/whip\/[^/]+\/([a-zA-Z0-9_-]+)(?:\/whip)?\/?$/);
      if (whipPathMatch?.[1]) {
        return `${u.origin}/watch/${encodeURIComponent(whipPathMatch[1])}/?muted=1&autoplay=1&playsinline=1`;
      }
      if (u.hostname.includes('vdo.ninja') || u.hostname.includes('obs.ninja')) {
        const pushId = u.searchParams.get('push');
        const viewId = u.searchParams.get('view');
        const whipout = u.searchParams.get('whipout');
        if (whipout) {
          try {
            const whipUrl = new URL(whipout);
            const whipStream =
              whipUrl.pathname.match(/\/([a-zA-Z0-9_-]+)\/whip\/?$/)?.[1] || pushId || viewId;
            if (whipStream) {
              return `${whipUrl.origin}/watch/${encodeURIComponent(whipStream)}/?muted=1&autoplay=1&playsinline=1`;
            }
          } catch {
            // Fall back to standard VDO normalization below
          }
        }
        if (pushId && !viewId) {
          const viewer = new URL(`${u.origin}${u.pathname}`);
          viewer.searchParams.set('view', pushId);
          viewer.searchParams.set('autoplay', '1');
          return viewer.toString();
        }
        if (viewId && !u.searchParams.has('autoplay')) {
          u.searchParams.set('autoplay', '1');
          return u.toString();
        }
      }
    } catch {
      // Keep clean URL
    }
  }
  return clean;
}

export function detectTypeFromUrl(type, url) {
  const safeType = ALLOWED_TYPES.includes(type) ? type : 'image';
  if (safeType === 'text') return 'text';
  const clean = normalizeUrl(url);
  if (
    clean.includes('vdo.ninja') ||
    clean.includes('obs.ninja') ||
    /\/watch\/[a-zA-Z0-9_-]+\/?(?:\?|$)/.test(clean) ||
    /\/whip\/[^/]+\/[a-zA-Z0-9_-]+(?:\/whip)?\/?(?:\?|$)/.test(clean)
  ) {
    return 'vdoninja';
  }
  if (clean.includes('youtube.com') || clean.includes('youtu.be') || clean.includes('youtube-nocookie.com')) return 'youtube';
  return safeType;
}

export function deriveSourceLabel(source) {
  if (!source) return '';
  const type = source.type;
  const cleanUrl = normalizeUrl(source.url);

  if (type === 'vdoninja') {
    try {
      const u = new URL(cleanUrl.startsWith('http') ? cleanUrl : `https://${cleanUrl}`);
      const watchMatch = u.pathname.match(/^\/watch\/([a-zA-Z0-9_-]+)\/?$/);
      const streamId =
        watchMatch?.[1] || u.searchParams.get('view') || u.searchParams.get('push') || u.searchParams.get('room');
      if (streamId) return `En Vivo · ${streamId}`;
    } catch {
      // Fallback below
    }
    return 'Video en vivo';
  }

  if (type === 'youtube') {
    const videoId = extractYoutubeId(cleanUrl);
    if (videoId) return `YouTube · ${videoId}`;
    return 'Video YouTube';
  }

  if (type === 'image') {
    if (source.title && !/^bible(?::|$)/i.test(source.title.trim())) {
      return `Imagen · ${source.title.trim().slice(0, 28)}`;
    }
    try {
      const u = new URL(cleanUrl.startsWith('/') ? `https://radiohermonfm.com${cleanUrl}` : cleanUrl);
      const segment = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
      if (segment) return `Imagen · ${segment.slice(0, 28)}`;
    } catch {
      // Fallback below
    }
    return 'Imagen';
  }

  return source.title?.trim() || 'Transmisión';
}

function sanitizeCaption(input, fallback = DEFAULT_CAPTION) {
  if (!input || typeof input !== 'object') return { ...DEFAULT_CAPTION };
  const text = typeof input.text === 'string' ? input.text : fallback.text;
  const visible = Boolean(input.visible && text.trim());
  return {
    visible,
    text,
    title: typeof input.title === 'string' ? input.title : fallback.title,
    bgColor: typeof input.bgColor === 'string' && input.bgColor.trim() ? input.bgColor.trim() : fallback.bgColor,
    textColor: typeof input.textColor === 'string' && input.textColor.trim() ? input.textColor.trim() : fallback.textColor,
  };
}

export function createSourceSnapshot(input, nowIso = new Date().toISOString()) {
  if (!input || typeof input !== 'object') return null;
  const rawUrl = normalizeUrl(input.url);
  const type = detectTypeFromUrl(input.type, rawUrl);
  const url = normalizeMediaUrl(type, rawUrl);
  if (!isMediaType(type) || !url) return null;

  const title = typeof input.title === 'string' && !/^bible(?::|$)/i.test(input.title.trim()) ? input.title.trim() : '';
  const snapshot = {
    id: stableSourceId(type, url),
    type,
    url,
    position: ALLOWED_POSITIONS.includes(input.position) ? input.position : 'inline',
    fit: ALLOWED_FITS.includes(input.fit) ? input.fit : 'contain',
    title,
    text: type === 'image' && typeof input.text === 'string' ? input.text : '',
    bgColor: typeof input.bgColor === 'string' && input.bgColor.trim() ? input.bgColor.trim() : '#1f2937',
    textColor: typeof input.textColor === 'string' && input.textColor.trim() ? input.textColor.trim() : '#ffffff',
    ...(type === 'vdoninja'
      ? {
          audioSource: input.audioSource === 'studio' ? 'studio' : 'radio',
          studioAudioOnly: Boolean(input.studioAudioOnly),
        }
      : {}),
    savedAt: typeof input.savedAt === 'string' ? input.savedAt : nowIso,
  };
  snapshot.label = typeof input.label === 'string' && input.label.trim() ? input.label.trim() : deriveSourceLabel(snapshot);
  return snapshot;
}

function upsertRecentSources(list, snapshot) {
  const existing = Array.isArray(list) ? list : [];
  if (!snapshot) return existing.slice(0, MAX_RECENT_SOURCES);
  const filtered = existing.filter((item) => item && item.id !== snapshot.id);
  return [snapshot, ...filtered].slice(0, MAX_RECENT_SOURCES);
}

function sanitizeRecentSources(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const clean = [];
  for (const raw of list) {
    const snap = createSourceSnapshot(raw, raw?.savedAt);
    if (!snap || seen.has(snap.id)) continue;
    seen.add(snap.id);
    clean.push(snap);
    if (clean.length >= MAX_RECENT_SOURCES) break;
  }
  return clean;
}

export function createDefaultOverlayState(nowIso = new Date().toISOString()) {
  return {
    visible: false,
    type: 'image',
    url: '',
    position: 'inline',
    fit: 'contain',
    source: 'url',
    title: '',
    text: '',
    bgColor: '#2563eb',
    textColor: '#ffffff',
    updated_at: nowIso,
    revision: 0,
    updatedBy: '',
    audioSource: 'radio',
    studioAudioOnly: false,
    caption: { ...DEFAULT_CAPTION },
    previousSource: null,
    recentSources: [],
  };
}

export function hydrateOverlayState(row) {
  const base = createDefaultOverlayState();
  if (!row || typeof row !== 'object') return base;

  const meta = row.state_meta && typeof row.state_meta === 'object' ? row.state_meta : {};
  const rawUrl = normalizeUrl(row.url);
  const rawType = row.type === 'facebook' ? 'image' : row.type;
  const type = ALLOWED_TYPES.includes(rawType) ? detectTypeFromUrl(rawType, rawUrl) : 'image';
  const url = type === 'text' ? '' : normalizeMediaUrl(type, rawUrl);
  const text = typeof row.text === 'string' ? row.text : '';

  const updatedAt =
    row.updated_at instanceof Date
      ? row.updated_at.toISOString()
      : typeof row.updated_at === 'string'
        ? row.updated_at
        : base.updated_at;

  const previousSource = createSourceSnapshot(meta.previousSource);
  const isLiveStudioMedia = Boolean(
    row.visible &&
      ((type === 'vdoninja' && url) ||
        (type === 'text' && text.trim() && previousSource?.type === 'vdoninja' && previousSource?.url))
  );
  const audioSource =
    isLiveStudioMedia && meta.audioSource === 'studio' ? 'studio' : 'radio';
  const studioAudioOnly = Boolean(isLiveStudioMedia && meta.studioAudioOnly);

  const hydrated = {
    visible: Boolean(row.visible && (type === 'text' ? text.trim() : url)),
    type,
    url,
    position: ALLOWED_POSITIONS.includes(row.position) ? row.position : 'inline',
    fit: ALLOWED_FITS.includes(row.fit) ? row.fit : 'contain',
    source: 'url',
    title: typeof row.title === 'string' ? row.title : '',
    text,
    bgColor: typeof (row.bg_color ?? row.bgColor) === 'string' ? row.bg_color ?? row.bgColor : base.bgColor,
    textColor: typeof (row.text_color ?? row.textColor) === 'string' ? row.text_color ?? row.textColor : base.textColor,
    updated_at: updatedAt,
    revision: Number.isInteger(meta.revision) && meta.revision >= 0 ? meta.revision : 0,
    updatedBy: typeof meta.updatedBy === 'string' ? meta.updatedBy : '',
    audioSource,
    studioAudioOnly,
    caption: sanitizeCaption(meta.caption),
    previousSource,
    recentSources: sanitizeRecentSources(meta.recentSources),
  };

  // Seed recentSources with active media if upgrading from legacy DB row without state_meta
  if (hydrated.visible && isMediaType(hydrated.type) && hydrated.url) {
    const activeSnap = createSourceSnapshot(hydrated, updatedAt);
    if (activeSnap && !hydrated.recentSources.some((item) => item.id === activeSnap.id)) {
      hydrated.recentSources = upsertRecentSources(hydrated.recentSources, activeSnap);
    }
  }

  return hydrated;
}

export function extractStateMeta(state) {
  const prevSnap = createSourceSnapshot(state.previousSource);
  const isLiveStudio = Boolean(
    state.visible &&
      ((state.type === 'vdoninja' && state.url) ||
        (state.type === 'text' && state.text?.trim() && prevSnap?.type === 'vdoninja' && prevSnap?.url))
  );
  return {
    revision: Number.isInteger(state.revision) ? state.revision : 0,
    updatedBy: typeof state.updatedBy === 'string' ? state.updatedBy : '',
    audioSource: isLiveStudio && state.audioSource === 'studio' ? 'studio' : 'radio',
    studioAudioOnly: Boolean(isLiveStudio && state.studioAudioOnly),
    caption: sanitizeCaption(state.caption),
    previousSource: prevSnap,
    recentSources: sanitizeRecentSources(state.recentSources),
  };
}

function finalizeState(current, next, actor, nowIso) {
  const safeActor = typeof actor === 'string' ? actor.trim().slice(0, 64) : '';
  return {
    ...current,
    ...next,
    source: 'url',
    updated_at: nowIso,
    revision: (Number.isInteger(current.revision) ? current.revision : 0) + 1,
    updatedBy: safeActor,
  };
}

function restoreSnapshot(current, targetSnap, actor, nowIso) {
  if (!targetSnap) return finalizeState(current, {}, actor, nowIso);

  const currentSnap =
    current.visible && isMediaType(current.type) && current.url
      ? createSourceSnapshot(current, nowIso)
      : null;

  let nextPrevious = current.previousSource;
  if (currentSnap && currentSnap.id !== targetSnap.id) {
    nextPrevious = currentSnap;
  } else if (nextPrevious && nextPrevious.id === targetSnap.id) {
    nextPrevious = null;
  }

  let nextRecent = current.recentSources;
  if (currentSnap) {
    nextRecent = upsertRecentSources(nextRecent, currentSnap);
  }
  const refreshedTarget = { ...targetSnap, savedAt: nowIso };
  nextRecent = upsertRecentSources(nextRecent, refreshedTarget);

  return finalizeState(
    current,
    {
      visible: true,
      type: refreshedTarget.type,
      url: refreshedTarget.url,
      position: refreshedTarget.position,
      fit: refreshedTarget.fit,
      title: refreshedTarget.title,
      text: refreshedTarget.text,
      bgColor: refreshedTarget.bgColor,
      textColor: refreshedTarget.textColor,
      audioSource: 'radio',
      studioAudioOnly: false,
      caption: { ...DEFAULT_CAPTION },
      previousSource: nextPrevious,
      recentSources: nextRecent,
    },
    actor,
    nowIso
  );
}

/**
 * Applies a structured, atomic multi-device action to the overlay state.
 */
export function applyOverlayAction(currentState, action, payload = {}, actor = '', nowIso = new Date().toISOString()) {
  const current = currentState || createDefaultOverlayState(nowIso);
  const p = payload && typeof payload === 'object' ? payload : {};

  switch (action) {
    case 'publish_media': {
      const rawUrl = normalizeUrl(p.url !== undefined ? p.url : current.url);
      const type = detectTypeFromUrl(p.type || current.type, rawUrl);
      if (!isMediaType(type)) {
        throw new Error('Tipo de medio no válido');
      }
      const url = normalizeMediaUrl(type, rawUrl);
      if (!isValidMediaUrl(url)) {
        throw new Error('Ingresa una URL válida para transmitir');
      }

      const position = ALLOWED_POSITIONS.includes(p.position) ? p.position : current.position;
      const fit = ALLOWED_FITS.includes(p.fit) ? p.fit : current.fit;
      const rawTitle = typeof p.title === 'string' ? p.title : '';
      const title = /^bible(?::|$)/i.test(rawTitle.trim()) ? '' : rawTitle.trim();
      const text = type === 'image' && typeof p.text === 'string' ? p.text : '';
      const bgColor = typeof p.bgColor === 'string' && p.bgColor.trim() ? p.bgColor.trim() : current.bgColor;
      const textColor = typeof p.textColor === 'string' && p.textColor.trim() ? p.textColor.trim() : current.textColor;
      const visible = p.visible !== undefined ? Boolean(p.visible) : true;

      const incomingSnap = createSourceSnapshot(
        { type, url, position, fit, title, text, bgColor, textColor, label: p.label },
        nowIso
      );

      const currentMediaSnap =
        current.visible && isMediaType(current.type) && current.url
          ? createSourceSnapshot(current, nowIso)
          : null;

      let previousSource = current.previousSource;
      if (currentMediaSnap && incomingSnap && currentMediaSnap.id !== incomingSnap.id) {
        previousSource = currentMediaSnap;
      } else if (previousSource && incomingSnap && previousSource.id === incomingSnap.id) {
        previousSource = null;
      }

      let recentSources = current.recentSources;
      if (currentMediaSnap) {
        recentSources = upsertRecentSources(recentSources, currentMediaSnap);
      }
      if (incomingSnap) {
        recentSources = upsertRecentSources(recentSources, incomingSnap);
      }

      const keepCaption = Boolean(
        p.keepCaption &&
          visible &&
          isVideoType(type) &&
          currentMediaSnap &&
          incomingSnap &&
          currentMediaSnap.id === incomingSnap.id &&
          current.caption?.visible
      );

      const requestedAudio = ALLOWED_AUDIO_SOURCES.includes(p.audioSource) ? p.audioSource : 'radio';
      const audioSource = visible && type === 'vdoninja' ? requestedAudio : 'radio';
      const studioAudioOnly = Boolean(visible && type === 'vdoninja' && p.studioAudioOnly);

      return finalizeState(
        current,
        {
          visible,
          type,
          url,
          position,
          fit,
          title,
          text,
          bgColor,
          textColor,
          audioSource,
          studioAudioOnly,
          caption: keepCaption ? sanitizeCaption(current.caption) : { ...DEFAULT_CAPTION },
          previousSource,
          recentSources,
        },
        actor,
        nowIso
      );
    }

    case 'publish_text': {
      const text = typeof p.text === 'string' ? p.text : '';
      const trimmed = text.trim();
      const title = typeof p.title === 'string' ? p.title : '';
      const bgColor = typeof p.bgColor === 'string' && p.bgColor.trim() ? p.bgColor.trim() : current.bgColor;
      const textColor = typeof p.textColor === 'string' && p.textColor.trim() ? p.textColor.trim() : current.textColor;
      const position = ALLOWED_POSITIONS.includes(p.position) ? p.position : current.position;
      const visible = p.visible !== undefined ? Boolean(p.visible) : true;
      const hasLiveVideo = Boolean(current.visible && isVideoType(current.type) && current.url);

      // Mode 1: Float text/verse over active video without interrupting or reloading the stream
      if (p.displayMode === 'over_video' && hasLiveVideo) {
        if (!visible || !trimmed) {
          return finalizeState(current, { caption: { ...DEFAULT_CAPTION } }, actor, nowIso);
        }
        return finalizeState(
          current,
          {
            caption: sanitizeCaption({
              visible: true,
              text,
              title,
              bgColor,
              textColor,
            }),
          },
          actor,
          nowIso
        );
      }

      // Mode 2: Full/inline text screen, preserving any currently live media source for 1-click return.
      // Never wipe an active stream when trying to publish empty text.
      if (visible && !trimmed) {
        throw new Error('Escribe un texto o versículo para transmitir');
      }

      // If we are already showing a text screen and publishing a 2nd verse, preserve the existing previousSource!
      const currentMediaSnap =
        current.visible && isMediaType(current.type) && current.url
          ? createSourceSnapshot(current, nowIso)
          : null;

      const previousSource = currentMediaSnap || current.previousSource;
      const recentSources = currentMediaSnap
        ? upsertRecentSources(current.recentSources, currentMediaSnap)
        : current.recentSources;

      const keepStudioAudioUnderText = Boolean(
        visible &&
          trimmed &&
          previousSource?.type === 'vdoninja' &&
          previousSource?.url &&
          (current.audioSource === 'studio' || previousSource.audioSource === 'studio')
      );

      return finalizeState(
        current,
        {
          visible: visible && Boolean(trimmed),
          type: 'text',
          url: '',
          position,
          title: trimmed ? title : '',
          text: trimmed ? text : '',
          bgColor,
          textColor,
          audioSource: keepStudioAudioUnderText ? 'studio' : 'radio',
          studioAudioOnly: keepStudioAudioUnderText ? Boolean(previousSource.studioAudioOnly) : false,
          caption: { ...DEFAULT_CAPTION },
          previousSource,
          recentSources,
        },
        actor,
        nowIso
      );
    }

    case 'clear_text': {
      // 1. If a caption is floating over video, remove only the caption so the video never cuts.
      if (current.caption?.visible) {
        return finalizeState(current, { caption: { ...DEFAULT_CAPTION } }, actor, nowIso);
      }

      // 2. If a text/verse screen temporarily replaced a saved media origin, restore it automatically.
      if (current.type === 'text' && current.previousSource) {
        const target = current.previousSource;
        const recentSources = upsertRecentSources(current.recentSources, { ...target, savedAt: nowIso });
        const restoredAudioSource =
          target.type === 'vdoninja' && (current.audioSource === 'studio' || target.audioSource === 'studio')
            ? 'studio'
            : 'radio';
        return finalizeState(
          current,
          {
            visible: true,
            type: target.type,
            url: target.url,
            position: target.position,
            fit: target.fit,
            title: target.title,
            text: target.text,
            bgColor: target.bgColor,
            textColor: target.textColor,
            audioSource: restoredAudioSource,
            studioAudioOnly: target.type === 'vdoninja' ? Boolean(target.studioAudioOnly) : false,
            caption: { ...DEFAULT_CAPTION },
            previousSource: null,
            recentSources,
          },
          actor,
          nowIso
        );
      }

      // 3. Standalone text with no previous video: wipe text/title completely so no ghost paused verse remains.
      if (current.type === 'text') {
        return finalizeState(
          current,
          {
            visible: false,
            text: '',
            title: '',
            caption: { ...DEFAULT_CAPTION },
          },
          actor,
          nowIso
        );
      }

      // 4. Stale clear_text while media is active/paused without caption: keep media untouched.
      return finalizeState(
        current,
        {
          caption: { ...DEFAULT_CAPTION },
        },
        actor,
        nowIso
      );
    }

    case 'restore_previous': {
      if (!current.previousSource) {
        throw new Error('No hay origen anterior para recuperar');
      }
      return restoreSnapshot(current, current.previousSource, actor, nowIso);
    }

    case 'restore_recent': {
      const id = typeof p.id === 'string' ? p.id.trim() : '';
      const target = current.recentSources.find((item) => item.id === id);
      if (!target) {
        throw new Error('Esa fuente ya no está en recientes');
      }
      return restoreSnapshot(current, target, actor, nowIso);
    }

    case 'remove_recent': {
      const id = typeof p.id === 'string' ? p.id.trim() : '';
      const recentSources = current.recentSources.filter((item) => item.id !== id);
      const previousSource = current.previousSource?.id === id ? null : current.previousSource;
      const currentSnap = createSourceSnapshot(current, nowIso);
      const removesCurrent = Boolean(id && currentSnap && currentSnap.id === id);
      if (removesCurrent) {
        return finalizeState(
          current,
          {
            visible: false,
            url: '',
            text: '',
            title: '',
            caption: { ...DEFAULT_CAPTION },
            recentSources,
            previousSource,
          },
          actor,
          nowIso
        );
      }
      return finalizeState(current, { recentSources, previousSource }, actor, nowIso);
    }

    case 'clear_recent': {
      const activeSnap =
        current.visible && isMediaType(current.type) && current.url
          ? createSourceSnapshot(current, nowIso)
          : null;
      const recentSources = activeSnap ? [activeSnap] : [];
      const isPausedMedia = !current.visible && isMediaType(current.type) && Boolean(current.url);
      return finalizeState(
        current,
        {
          ...(isPausedMedia ? { url: '', text: '', title: '', caption: { ...DEFAULT_CAPTION } } : {}),
          previousSource: null,
          recentSources,
        },
        actor,
        nowIso
      );
    }

    case 'set_visibility': {
      const visible = Boolean(p.visible);
      if (visible && !hasRenderableContent(current)) {
        throw new Error('No hay transmisión cargada para reanudar');
      }
      return finalizeState(
        current,
        {
          visible,
          ...(!visible ? { audioSource: 'radio' } : {}),
        },
        actor,
        nowIso
      );
    }

    case 'set_audio_source': {
      const audioSource = ALLOWED_AUDIO_SOURCES.includes(p.audioSource) ? p.audioSource : null;
      if (!audioSource) {
        throw new Error('Fuente de audio no válida');
      }
      const isLiveStudio = Boolean(
        current.visible &&
          ((current.type === 'vdoninja' && current.url) ||
            (current.type === 'text' && current.previousSource?.type === 'vdoninja' && current.previousSource?.url))
      );
      if (audioSource === 'studio' && !isLiveStudio) {
        throw new Error('Activa primero una transmisión de Estudio al aire para reemplazar el audio');
      }
      const studioAudioOnly =
        p.studioAudioOnly !== undefined ? Boolean(p.studioAudioOnly && isLiveStudio) : Boolean(current.studioAudioOnly);
      const nextPrevious =
        current.type === 'text' && current.previousSource?.type === 'vdoninja'
          ? { ...current.previousSource, audioSource, studioAudioOnly }
          : current.previousSource;
      return finalizeState(current, { audioSource, studioAudioOnly, previousSource: nextPrevious }, actor, nowIso);
    }

    case 'set_position': {
      if (!ALLOWED_POSITIONS.includes(p.position)) {
        throw new Error('Modo de pantalla no válido');
      }
      return finalizeState(current, { position: p.position }, actor, nowIso);
    }

    case 'stop_all': {
      const clearHistory = Boolean(p.clearHistory);
      const currentMediaSnap =
        current.visible && isMediaType(current.type) && current.url
          ? createSourceSnapshot(current, nowIso)
          : null;
      const recentSources = clearHistory
        ? []
        : currentMediaSnap
          ? upsertRecentSources(current.recentSources, currentMediaSnap)
          : current.recentSources;

      return finalizeState(
        current,
        {
          visible: false,
          url: '',
          text: '',
          title: '',
          audioSource: 'radio',
          studioAudioOnly: false,
          caption: { ...DEFAULT_CAPTION },
          previousSource: null,
          recentSources,
        },
        actor,
        nowIso
      );
    }

    default:
      throw new Error(`Unsupported overlay action: ${String(action)}`);
  }
}

/**
 * Backward-compatible handler for legacy `PUT /overlay` callers.
 */
export function applyLegacyPut(currentState, body = {}, actor = '', nowIso = new Date().toISOString()) {
  const current = currentState || createDefaultOverlayState(nowIso);
  const b = body && typeof body === 'object' ? body : {};
  const rawUrl = b.url !== undefined ? normalizeUrl(b.url) : current.url;
  const requestedType = ALLOWED_TYPES.includes(b.type) ? b.type : current.type;
  const finalType = detectTypeFromUrl(requestedType, rawUrl);
  const visible = Boolean(b.visible);

  if (finalType === 'text') {
    const text = typeof b.text === 'string' ? b.text : current.text;
    const trimmed = text.trim();
    if (!visible || !trimmed) {
      return finalizeState(
        current,
        {
          visible: false,
          type: 'text',
          url: '',
          position: ALLOWED_POSITIONS.includes(b.position) ? b.position : current.position,
          title: '',
          text: trimmed ? text : '',
          bgColor: typeof b.bgColor === 'string' && b.bgColor.trim() ? b.bgColor.trim() : current.bgColor,
          textColor: typeof b.textColor === 'string' && b.textColor.trim() ? b.textColor.trim() : current.textColor,
          caption: { ...DEFAULT_CAPTION },
          previousSource: trimmed ? current.previousSource : null,
        },
        actor,
        nowIso
      );
    }
    return applyOverlayAction(
      current,
      'publish_text',
      {
        visible: true,
        text,
        title: typeof b.title === 'string' ? b.title : current.title,
        bgColor: typeof b.bgColor === 'string' ? b.bgColor : current.bgColor,
        textColor: typeof b.textColor === 'string' ? b.textColor : current.textColor,
        position: b.position,
        displayMode: 'replace',
      },
      actor,
      nowIso
    );
  }

  if (!rawUrl || !isValidMediaUrl(normalizeMediaUrl(finalType, rawUrl))) {
    return finalizeState(
      current,
      {
        visible: false,
        type: finalType,
        url: '',
        position: ALLOWED_POSITIONS.includes(b.position) ? b.position : current.position,
        fit: ALLOWED_FITS.includes(b.fit) ? b.fit : current.fit,
        title: typeof b.title === 'string' ? b.title : '',
        text: typeof b.text === 'string' ? b.text : '',
        bgColor: typeof b.bgColor === 'string' ? b.bgColor : current.bgColor,
        textColor: typeof b.textColor === 'string' ? b.textColor : current.textColor,
        caption: { ...DEFAULT_CAPTION },
        previousSource: null,
      },
      actor,
      nowIso
    );
  }

  return applyOverlayAction(
    current,
    'publish_media',
    {
      visible,
      type: finalType,
      url: rawUrl,
      position: b.position,
      fit: b.fit,
      title: b.title,
      text: b.text,
      bgColor: b.bgColor,
      textColor: b.textColor,
    },
    actor,
    nowIso
  );
}

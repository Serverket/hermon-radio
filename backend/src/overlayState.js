const ALLOWED_TYPES = ['image', 'youtube', 'text', 'vdoninja', 'twitch', 'custom'];
const MEDIA_TYPES = new Set(['image', 'youtube', 'vdoninja', 'twitch', 'custom']);
const VIDEO_TYPES = new Set(['vdoninja', 'youtube']);
const ALLOWED_POSITIONS = ['inline', 'fullscreen'];
const ALLOWED_FITS = ['contain', 'cover'];
const MAX_RECENT_SOURCES = 5;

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
  if (val.startsWith('<iframe') && val.includes('src="')) {
    const match = val.match(/src="([^"]+)"/);
    if (match?.[1]) val = match[1].trim();
  }
  return val;
}

export function detectTypeFromUrl(type, url) {
  const safeType = ALLOWED_TYPES.includes(type) ? type : 'image';
  if (safeType === 'text') return 'text';
  const clean = normalizeUrl(url);
  if (clean.includes('vdo.ninja') || clean.includes('obs.ninja')) return 'vdoninja';
  if (clean.includes('youtube.com') || clean.includes('youtu.be')) return 'youtube';
  return safeType;
}

export function deriveSourceLabel(source) {
  if (!source) return '';
  const type = source.type;
  const cleanUrl = normalizeUrl(source.url);

  if (type === 'vdoninja') {
    try {
      const u = new URL(cleanUrl.startsWith('http') ? cleanUrl : `https://${cleanUrl}`);
      const streamId = u.searchParams.get('view') || u.searchParams.get('push') || u.searchParams.get('room');
      if (streamId) return `En Vivo · ${streamId}`;
    } catch {
      // Fallback below
    }
    return 'Video en vivo';
  }

  if (type === 'youtube') {
    try {
      const u = new URL(cleanUrl.startsWith('http') ? cleanUrl : `https://${cleanUrl}`);
      const videoId =
        u.hostname === 'youtu.be'
          ? u.pathname.replace(/^\/+/, '').split('/')[0]
          : u.searchParams.get('v') || u.pathname.split('/embed/')[1]?.split('/')[0];
      if (videoId) return `YouTube · ${videoId}`;
    } catch {
      // Fallback below
    }
    return 'Video YouTube';
  }

  if (type === 'image') {
    if (source.title && !/^bible(?::|$)/i.test(source.title.trim())) {
      return `Imagen · ${source.title.trim().slice(0, 28)}`;
    }
    try {
      const u = new URL(cleanUrl);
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
  const url = normalizeUrl(input.url);
  const type = detectTypeFromUrl(input.type, url);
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
    caption: { ...DEFAULT_CAPTION },
    previousSource: null,
    recentSources: [],
  };
}

export function hydrateOverlayState(row) {
  const base = createDefaultOverlayState();
  if (!row || typeof row !== 'object') return base;

  const meta = row.state_meta && typeof row.state_meta === 'object' ? row.state_meta : {};
  const url = normalizeUrl(row.url);
  const rawType = row.type === 'facebook' ? 'image' : row.type;
  const type = ALLOWED_TYPES.includes(rawType) ? detectTypeFromUrl(rawType, url) : 'image';

  const updatedAt =
    row.updated_at instanceof Date
      ? row.updated_at.toISOString()
      : typeof row.updated_at === 'string'
        ? row.updated_at
        : base.updated_at;

  const hydrated = {
    visible: Boolean(row.visible),
    type,
    url: type === 'text' ? '' : url,
    position: ALLOWED_POSITIONS.includes(row.position) ? row.position : 'inline',
    fit: ALLOWED_FITS.includes(row.fit) ? row.fit : 'contain',
    source: 'url',
    title: typeof row.title === 'string' ? row.title : '',
    text: typeof row.text === 'string' ? row.text : '',
    bgColor: typeof (row.bg_color ?? row.bgColor) === 'string' ? row.bg_color ?? row.bgColor : base.bgColor,
    textColor: typeof (row.text_color ?? row.textColor) === 'string' ? row.text_color ?? row.textColor : base.textColor,
    updated_at: updatedAt,
    revision: Number.isInteger(meta.revision) && meta.revision >= 0 ? meta.revision : 0,
    updatedBy: typeof meta.updatedBy === 'string' ? meta.updatedBy : '',
    caption: sanitizeCaption(meta.caption),
    previousSource: createSourceSnapshot(meta.previousSource),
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
  return {
    revision: Number.isInteger(state.revision) ? state.revision : 0,
    updatedBy: typeof state.updatedBy === 'string' ? state.updatedBy : '',
    caption: sanitizeCaption(state.caption),
    previousSource: createSourceSnapshot(state.previousSource),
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
      const url = normalizeUrl(p.url !== undefined ? p.url : current.url);
      const type = detectTypeFromUrl(p.type || current.type, url);
      if (!isMediaType(type)) {
        throw new Error('Invalid media type');
      }
      if (!url) {
        throw new Error('Media URL is required');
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
      // If we are already showing a text screen and publishing a 2nd verse, preserve the existing previousSource!
      const currentMediaSnap =
        current.visible && isMediaType(current.type) && current.url
          ? createSourceSnapshot(current, nowIso)
          : null;

      const previousSource = currentMediaSnap || current.previousSource;
      const recentSources = currentMediaSnap
        ? upsertRecentSources(current.recentSources, currentMediaSnap)
        : current.recentSources;

      return finalizeState(
        current,
        {
          visible: visible && Boolean(trimmed),
          type: 'text',
          url: '',
          position,
          title: trimmed ? title : '',
          text,
          bgColor,
          textColor,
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
            caption: { ...DEFAULT_CAPTION },
            previousSource: null,
            recentSources,
          },
          actor,
          nowIso
        );
      }

      // 3. Standalone text with no previous video: hide cleanly as before.
      return finalizeState(
        current,
        {
          visible: false,
          title: '',
          caption: { ...DEFAULT_CAPTION },
        },
        actor,
        nowIso
      );
    }

    case 'restore_previous': {
      if (!current.previousSource) {
        throw new Error('No previous source available to restore');
      }
      return restoreSnapshot(current, current.previousSource, actor, nowIso);
    }

    case 'restore_recent': {
      const id = typeof p.id === 'string' ? p.id.trim() : '';
      const target = current.recentSources.find((item) => item.id === id);
      if (!target) {
        throw new Error('Recent source not found');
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

    case 'set_visibility': {
      const visible = Boolean(p.visible);
      return finalizeState(current, { visible }, actor, nowIso);
    }

    case 'set_position': {
      if (!ALLOWED_POSITIONS.includes(p.position)) {
        throw new Error('Invalid position');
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
    return applyOverlayAction(
      current,
      'publish_text',
      {
        visible,
        text: typeof b.text === 'string' ? b.text : current.text,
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

  if (!rawUrl) {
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

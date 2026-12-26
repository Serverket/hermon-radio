export const DEFAULT_CAPTION = {
  visible: false,
  text: '',
  title: '',
  bgColor: '#fbf5e6',
  textColor: '#261d10',
};

export const DEFAULT_OVERLAY = {
  visible: false,
  type: 'image',
  url: '',
  title: '',
  text: '',
  bgColor: '#1f2937',
  textColor: '#ffffff',
  position: 'inline',
  fit: 'contain',
  revision: 0,
  updatedBy: '',
  audioSource: 'radio',
  studioAudioOnly: false,
  caption: { ...DEFAULT_CAPTION },
  previousSource: null,
  recentSources: [],
};

export function normalizeOverlayState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  let type = src.type || DEFAULT_OVERLAY.type;
  const url = typeof src.url === 'string' ? src.url : DEFAULT_OVERLAY.url;

  if (type !== 'text' && url) {
    if (url.includes('vdo.ninja') || url.includes('obs.ninja')) type = 'vdoninja';
    else if (url.includes('youtube.com') || url.includes('youtu.be')) type = 'youtube';
  }

  const rawCaption = src.caption && typeof src.caption === 'object' ? src.caption : DEFAULT_CAPTION;
  const captionText = typeof rawCaption.text === 'string' ? rawCaption.text : '';

  const prevSource = src.previousSource && typeof src.previousSource === 'object' ? src.previousSource : null;
  const supportsStudioAudio = Boolean(
    Boolean(src.visible) &&
      (type === 'vdoninja' || (type === 'text' && prevSource?.type === 'vdoninja' && prevSource?.url))
  );

  return {
    ...DEFAULT_OVERLAY,
    ...src,
    visible: Boolean(src.visible),
    type,
    url: type === 'text' ? '' : url,
    title: typeof src.title === 'string' ? src.title : '',
    text: typeof src.text === 'string' ? src.text : '',
    bgColor: typeof src.bgColor === 'string' && src.bgColor ? src.bgColor : DEFAULT_OVERLAY.bgColor,
    textColor: typeof src.textColor === 'string' && src.textColor ? src.textColor : DEFAULT_OVERLAY.textColor,
    position: src.position === 'fullscreen' ? 'fullscreen' : 'inline',
    fit: src.fit === 'cover' ? 'cover' : 'contain',
    revision: Number.isInteger(src.revision) ? src.revision : 0,
    updatedBy: typeof src.updatedBy === 'string' ? src.updatedBy : '',
    audioSource: src.audioSource === 'studio' && supportsStudioAudio ? 'studio' : 'radio',
    studioAudioOnly: Boolean(src.studioAudioOnly && supportsStudioAudio),
    caption: {
      visible: Boolean(rawCaption.visible && captionText.trim()),
      text: captionText,
      title: typeof rawCaption.title === 'string' ? rawCaption.title : '',
      bgColor: typeof rawCaption.bgColor === 'string' && rawCaption.bgColor ? rawCaption.bgColor : DEFAULT_CAPTION.bgColor,
      textColor: typeof rawCaption.textColor === 'string' && rawCaption.textColor ? rawCaption.textColor : DEFAULT_CAPTION.textColor,
    },
    previousSource: prevSource,
    recentSources: Array.isArray(src.recentSources) ? src.recentSources : [],
  };
}

export const BIBLE_OVERLAY_DEFAULT_COLORS = {
  bgColor: '#fbf5e6',
  textColor: '#261d10',
};

export const BIBLE_COLOR_PRESETS = [
  { id: 'pergamino', label: 'Pergamino', bgColor: '#fbf5e6', textColor: '#261d10' },
  { id: 'salvia', label: 'Salvia', bgColor: '#eef6f1', textColor: '#153226' },
  { id: 'cielo', label: 'Cielo', bgColor: '#eef4fb', textColor: '#182944' },
  { id: 'noche', label: 'Noche', bgColor: '#172030', textColor: '#f8f3e6' },
];

/**
 * Normalizes a 3- or 6-digit hex color string to `#rrggbb`, or falls back safely
 * so color pickers, previews, and broadcast payloads never render broken styles.
 */
export function resolveHexColor(value, fallback) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

/**
 * Returns `true` when the normalized hex color is perceptually light, so borders,
 * golden badges, and verse superscripts maintain crisp contrast on any background.
 */
export function isLightHexColor(hex) {
  const safe = resolveHexColor(hex, '#1f2937');
  const r = parseInt(safe.slice(1, 3), 16);
  const g = parseInt(safe.slice(3, 5), 16);
  const b = parseInt(safe.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance >= 0.58;
}

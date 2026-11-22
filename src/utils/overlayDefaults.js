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
};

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

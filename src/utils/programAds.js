import { extractInstagramLinks } from './programContact.js';

const VIDEO_EXTENSION_RE = /\.(mp4|webm|ogg|m4v|mov)(\?.*)?$/i;
const SAFE_EXTERNAL_URL_RE = /^(https?:\/\/|mailto:|tel:)/i;
const SPONSOR_FOOTER_PREFIX_RE = /^Patrocinadores:\s*(.+)$/i;
const SPONSOR_CONTACT_RE = /^(escríbenos|contáctanos|contacto|comunícate)\b/i;

/**
 * Determines whether a static program ad uses a video or image asset.
 */
export function resolveAdMediaType(ad) {
  if (!ad?.src) return null;
  if (ad.type === 'video' || ad.type === 'image') return ad.type;
  return VIDEO_EXTENSION_RE.test(ad.src) ? 'video' : 'image';
}

export function sanitizeAdUrl(url) {
  const trimmed = typeof url === 'string' ? url.trim() : '';
  return SAFE_EXTERNAL_URL_RE.test(trimmed) ? trimmed : '';
}

function normalizeAdEntry(item, idx, prefix = 'ad') {
  const src = typeof item.src === 'string' ? item.src.trim() : '';
  const title = typeof item.title === 'string' ? item.title.trim() : '';
  const subtitle = typeof item.subtitle === 'string' ? item.subtitle.trim() : '';
  const mediaType = resolveAdMediaType({ ...item, src });
  const rawDuration = Number(item.durationMs);
  const defaultDurationMs = mediaType === 'video' ? 30000 : 15000;
  const explicitUrl = sanitizeAdUrl(item.url);
  const autoInstagram = !explicitUrl
    ? extractInstagramLinks(`${title} ${subtitle}`)[0] || null
    : null;
  const resolvedUrl = explicitUrl || autoInstagram?.url || '';
  const explicitLabel = typeof item.linkLabel === 'string' && item.linkLabel.trim() ? item.linkLabel.trim() : '';
  return {
    id: item.id || `${prefix}-${src || title}-${idx}`,
    mediaType,
    src,
    poster: typeof item.poster === 'string' ? item.poster.trim() : '',
    alt: typeof item.alt === 'string' ? item.alt.trim() : '',
    title,
    subtitle,
    badge: typeof item.badge === 'string' ? item.badge.trim() : '',
    url: resolvedUrl,
    isInstagram: Boolean(autoInstagram) || /^https?:\/\/(?:www\.)?instagram\.com\//i.test(resolvedUrl),
    linkLabel: explicitLabel || (autoInstagram ? 'Instagram ↗' : 'Visitar ↗'),
    hasAudio: item.hasAudio !== false,
    durationMs: Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : defaultDurationMs,
    isContactNote: Boolean(item.isContactNote) || (!src && SPONSOR_CONTACT_RE.test(title)),
  };
}

/**
 * Picks a fair, time-slot-distributed starting index across rotating media ads
 * proportional to each ad's `durationMs` so short visits distribute evenly across
 * all sponsors rather than always favoring index 0.
 */
export function getInitialRotatingAdIndex(mediaAds, nowMs = Date.now()) {
  if (!Array.isArray(mediaAds) || mediaAds.length <= 1) return 0;
  const durations = mediaAds.map((ad) =>
    Number.isFinite(ad?.durationMs) && ad.durationMs > 0
      ? ad.durationMs
      : ad?.mediaType === 'video'
        ? 30000
        : 15000
  );
  const totalMs = durations.reduce((acc, d) => acc + d, 0);
  if (totalMs <= 0) return 0;
  let offset = ((nowMs % totalMs) + totalMs) % totalMs;
  for (let i = 0; i < durations.length; i += 1) {
    if (offset < durations[i]) return i;
    offset -= durations[i];
  }
  return 0;
}

/**
 * Extracts structured text-only sponsor entries from a `Patrocinadores: ...` program footer.
 */
export function extractFooterSponsorAds(footer) {
  if (typeof footer !== 'string') return [];
  const match = footer.trim().match(SPONSOR_FOOTER_PREFIX_RE);
  if (!match) return [];

  return match[1]
    .split('|')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((title, idx) => normalizeAdEntry({ title }, idx, 'footer-sponsor'));
}

/**
 * Normalizes `program.ads` (or `program.ad`) combined with any text sponsors
 * auto-extracted from `program.footer` (`Patrocinadores: ...`), deduplicated by title.
 */
export function normalizeProgramAds(program) {
  if (!program) return [];
  const rawList = Array.isArray(program.ads)
    ? program.ads
    : program.ad
      ? [program.ad]
      : [];

  const explicitAds = rawList
    .filter((item) => item && (item.src || item.title))
    .map((item, idx) => normalizeAdEntry(item, idx));

  const footerSponsors = extractFooterSponsorAds(program.footer || program.description || '');
  if (!footerSponsors.length) return explicitAds;

  const seenTitles = new Set(
    explicitAds.map((ad) => ad.title.toLowerCase()).filter(Boolean)
  );
  const merged = [...explicitAds];
  for (const sponsor of footerSponsors) {
    const key = sponsor.title.toLowerCase();
    if (!seenTitles.has(key)) {
      seenTitles.add(key);
      merged.push(sponsor);
    }
  }
  return merged;
}


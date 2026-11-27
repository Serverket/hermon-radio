export const RADIO_SHARE_URL = 'https://www.radiohermonfm.com';
const MAX_PASSAGE_VERSES = 5;
const REFERENCE_HEADER_RE = /^(.+?)\s*\((RVR\s*1960|RVR1960)\)\s*$/i;
const NUMBERED_VERSE_RE = /^(\d{1,3})\.\s+(.+)$/;

export function buildBiblePassage({ bookMeta, chapter, startVerse, requestedCount, chapterVerses }) {
  const maxCount = Math.min(MAX_PASSAGE_VERSES, chapterVerses.length - startVerse + 1);
  const count = Math.min(Math.max(1, requestedCount), maxCount);
  const endVerse = startVerse + count - 1;
  const refLabel = `${bookMeta.shortTitle} ${chapter}:${startVerse}${count > 1 ? `-${endVerse}` : ''}`;
  const displayItems = chapterVerses.slice(startVerse - 1, endVerse).map((text, idx) => ({
    verseNumber: startVerse + idx,
    text,
  }));
  const reference = `${refLabel} (RVR1960)`;
  const lines = displayItems.map(({ verseNumber, text }) => (count > 1 ? `${verseNumber}. ${text}` : text));
  const shareBody = `${reference}\n"${lines.join(' ')}"\n\n— Radio Hermón 95.3 FM`;
  const shareMessage = `${shareBody}\n${RADIO_SHARE_URL}`;

  return {
    refLabel,
    count,
    maxCount,
    displayItems,
    screenText: [reference, ...lines].join('\n'),
    shareBody,
    shareMessage,
    whatsappUrl: `https://wa.me/?text=${encodeURIComponent(shareMessage)}`,
    telegramUrl: `https://t.me/share/url?url=${encodeURIComponent(RADIO_SHARE_URL)}&text=${encodeURIComponent(shareBody)}`,
  };
}

/**
 * Returns `true` when the first non-empty line of `text` is a structured Bible
 * reference header like `Salmos 23:1 (RVR1960)`.
 */
export function hasScriptureHeaderLine(text) {
  if (typeof text !== 'string') return false;
  const firstLine = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find(Boolean);
  return Boolean(firstLine && REFERENCE_HEADER_RE.test(firstLine));
}

/**
 * Detects whether a text overlay originated from the Bible module (via its
 * `bible:` title marker or an `(RVR1960)` reference header line).
 */
export function isBibleOverlayText(text, title = '') {
  if (typeof title === 'string' && /^bible(?::|$)/i.test(title.trim())) return true;
  return hasScriptureHeaderLine(text);
}

/**
 * Parses a Bible overlay's plain text into structured reference + verse lines
 * so listeners and previews render it with Radio Hermón's Scripture styling.
 */
export function parseScriptureOverlay(text, title = '', { force = false } = {}) {
  if (!force && !isBibleOverlayText(text, title)) return null;

  const rawLines = (typeof text === 'string' ? text : '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  let reference = '';
  let version = 'RVR1960';
  let bodyLines = rawLines;

  if (rawLines.length > 0) {
    const headerMatch = rawLines[0].match(REFERENCE_HEADER_RE);
    if (headerMatch) {
      reference = headerMatch[1].trim();
      version = headerMatch[2].replace(/\s+/g, '').toUpperCase();
      bodyLines = rawLines.slice(1);
    }
  }

  if (!reference && typeof title === 'string') {
    const titleRef = title.trim().replace(/^bible:?/i, '').trim();
    if (titleRef) reference = titleRef;
  }

  const verses = bodyLines.map((line) => {
    const match = line.match(NUMBERED_VERSE_RE);
    if (match) {
      return { num: match[1], text: match[2].trim() };
    }
    return { num: null, text: line };
  });

  const isSingleQuote = verses.length === 1 && !verses[0].num;

  return {
    reference,
    version,
    verses,
    isSingleQuote,
  };
}

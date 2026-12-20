// Comprehensive Spanish spoken & written Bible citation extractor for RVR1960 sermons.
// Handles all 66 books, ordinal/cardinal spoken Spanish numbers (1-176), abbreviations,
// spoken intros ("primera carta a los Corintios", "evangelio según San Juan"),
// all chapter/verse phrasing ("capítulo 1, versículos del 1 al 3", "del versículo 1 hasta el 5",
// "Juan 3, 16", "Romanos ocho veintiocho"), single-chapter books ("Judas 24"),
// and cross-chunk anaphoric follow-ups ("ahora el versículo 28", "en el capítulo 9, versículo 3").

const RVR1960_BOOKS = [
  { key: 'genesis', name: 'Génesis', chapters: 50, aliases: ['genesis', 'gn', 'gen'] },
  { key: 'exodo', name: 'Éxodo', chapters: 40, aliases: ['exodo', 'ex'] },
  { key: 'levitico', name: 'Levítico', chapters: 27, aliases: ['levitico', 'lv', 'lev'] },
  { key: 'numeros', name: 'Números', chapters: 36, aliases: ['numeros', 'nm', 'num'] },
  { key: 'deuteronomio', name: 'Deuteronomio', chapters: 34, aliases: ['deuteronomio', 'dt', 'deut'] },
  { key: 'josue', name: 'Josué', chapters: 24, aliases: ['josue', 'jos'] },
  { key: 'jueces', name: 'Jueces', chapters: 21, aliases: ['jueces', 'jue'] },
  { key: 'rut', name: 'Rut', chapters: 4, aliases: ['rut', 'ruth'] },
  { key: '1_samuel', name: '1 Samuel', chapters: 31, aliases: ['1 samuel', '1 sam', '1 s'] },
  { key: '2_samuel', name: '2 Samuel', chapters: 24, aliases: ['2 samuel', '2 sam', '2 s'] },
  { key: '1_reyes', name: '1 Reyes', chapters: 22, aliases: ['1 reyes', '1 re', '1 r'] },
  { key: '2_reyes', name: '2 Reyes', chapters: 25, aliases: ['2 reyes', '2 re', '2 r'] },
  { key: '1_cronicas', name: '1 Crónicas', chapters: 29, aliases: ['1 cronicas', '1 cr', '1 cro', '1 cron'] },
  { key: '2_cronicas', name: '2 Crónicas', chapters: 36, aliases: ['2 cronicas', '2 cr', '2 cro', '2 cron'] },
  { key: 'esdras', name: 'Esdras', chapters: 10, aliases: ['esdras', 'esd'] },
  { key: 'nehemias', name: 'Nehemías', chapters: 13, aliases: ['nehemias', 'neh'] },
  { key: 'ester', name: 'Ester', chapters: 10, aliases: ['ester', 'esther', 'est'] },
  { key: 'job', name: 'Job', chapters: 42, aliases: ['job'] },
  { key: 'salmos', name: 'Salmos', chapters: 150, aliases: ['salmos', 'salmo', 'sal'] },
  { key: 'proverbios', name: 'Proverbios', chapters: 31, aliases: ['proverbios', 'proverbio', 'prov', 'pr'] },
  { key: 'eclesiastes', name: 'Eclesiastés', chapters: 12, aliases: ['eclesiastes', 'ecl', 'ec'] },
  { key: 'cantares', name: 'Cantares', chapters: 8, aliases: ['cantares', 'cantar de los cantares', 'cant'] },
  { key: 'isaias', name: 'Isaías', chapters: 66, aliases: ['isaias', 'is', 'isa'] },
  { key: 'jeremias', name: 'Jeremías', chapters: 52, aliases: ['jeremias', 'jer'] },
  { key: 'lamentaciones', name: 'Lamentaciones', chapters: 5, aliases: ['lamentaciones', 'lam'] },
  { key: 'ezequiel', name: 'Ezequiel', chapters: 48, aliases: ['ezequiel', 'ez', 'ezeq'] },
  { key: 'daniel', name: 'Daniel', chapters: 12, aliases: ['daniel', 'dn', 'dan'] },
  { key: 'oseas', name: 'Oseas', chapters: 14, aliases: ['oseas', 'os'] },
  { key: 'joel', name: 'Joel', chapters: 3, aliases: ['joel', 'jl'] },
  { key: 'amos', name: 'Amós', chapters: 9, aliases: ['amos', 'am'] },
  { key: 'abdias', name: 'Abdías', chapters: 1, aliases: ['abdias', 'abd'] },
  { key: 'jonas', name: 'Jonás', chapters: 4, aliases: ['jonas', 'jon'] },
  { key: 'miqueas', name: 'Miqueas', chapters: 7, aliases: ['miqueas', 'miq'] },
  { key: 'nahum', name: 'Nahúm', chapters: 3, aliases: ['nahum', 'nah'] },
  { key: 'habacuc', name: 'Habacuc', chapters: 3, aliases: ['habacuc', 'hab'] },
  { key: 'sofonias', name: 'Sofonías', chapters: 3, aliases: ['sofonias', 'sof'] },
  { key: 'hageo', name: 'Hageo', chapters: 2, aliases: ['hageo', 'hag'] },
  { key: 'zacarias', name: 'Zacarías', chapters: 14, aliases: ['zacarias', 'zac'] },
  { key: 'malaquias', name: 'Malaquías', chapters: 4, aliases: ['malaquias', 'mal'] },
  { key: 'mateo', name: 'Mateo', chapters: 28, aliases: ['mateo', 'mt', 'mat'] },
  { key: 'marcos', name: 'Marcos', chapters: 16, aliases: ['marcos', 'mc', 'mar'] },
  { key: 'lucas', name: 'Lucas', chapters: 24, aliases: ['lucas', 'lc', 'luc'] },
  { key: 'juan', name: 'Juan', chapters: 21, aliases: ['juan', 'jn'] },
  { key: 'hechos', name: 'Hechos', chapters: 28, aliases: ['hechos', 'hechos de los apostoles', 'hch'] },
  { key: 'romanos', name: 'Romanos', chapters: 16, aliases: ['romanos', 'rom', 'ro'] },
  { key: '1_corintios', name: '1 Corintios', chapters: 16, aliases: ['1 corintios', '1 cor', '1 co'] },
  { key: '2_corintios', name: '2 Corintios', chapters: 13, aliases: ['2 corintios', '2 cor', '2 co'] },
  { key: 'galatas', name: 'Gálatas', chapters: 6, aliases: ['galatas', 'gal'] },
  { key: 'efesios', name: 'Efesios', chapters: 6, aliases: ['efesios', 'ef'] },
  { key: 'filipenses', name: 'Filipenses', chapters: 4, aliases: ['filipenses', 'fil', 'flp'] },
  { key: 'colosenses', name: 'Colosenses', chapters: 4, aliases: ['colosenses', 'col'] },
  { key: '1_tesalonicenses', name: '1 Tesalonicenses', chapters: 5, aliases: ['1 tesalonicenses', '1 tes', '1 ts'] },
  { key: '2_tesalonicenses', name: '2 Tesalonicenses', chapters: 3, aliases: ['2 tesalonicenses', '2 tes', '2 ts'] },
  { key: '1_timoteo', name: '1 Timoteo', chapters: 6, aliases: ['1 timoteo', '1 tim', '1 ti'] },
  { key: '2_timoteo', name: '2 Timoteo', chapters: 4, aliases: ['2 timoteo', '2 tim', '2 ti'] },
  { key: 'tito', name: 'Tito', chapters: 3, aliases: ['tito', 'tit'] },
  { key: 'filemon', name: 'Filemón', chapters: 1, aliases: ['filemon', 'flm'] },
  { key: 'hebreos', name: 'Hebreos', chapters: 13, aliases: ['hebreos', 'heb'] },
  { key: 'santiago', name: 'Santiago', chapters: 5, aliases: ['santiago', 'stg', 'sant'] },
  { key: '1_pedro', name: '1 Pedro', chapters: 5, aliases: ['1 pedro', '1 pe', '1 ped', '1 p'] },
  { key: '2_pedro', name: '2 Pedro', chapters: 3, aliases: ['2 pedro', '2 pe', '2 ped', '2 p'] },
  { key: '1_juan', name: '1 Juan', chapters: 5, aliases: ['1 juan', '1 jn'] },
  { key: '2_juan', name: '2 Juan', chapters: 1, aliases: ['2 juan', '2 jn'] },
  { key: '3_juan', name: '3 Juan', chapters: 1, aliases: ['3 juan', '3 jn'] },
  { key: 'judas', name: 'Judas', chapters: 1, aliases: ['judas', 'jud'] },
  { key: 'apocalipsis', name: 'Apocalipsis', chapters: 22, aliases: ['apocalipsis', 'apoc', 'ap', 'revelacion'] },
];

const SHORT_ABBR_SET = new Set(
  RVR1960_BOOKS.flatMap((b) => b.aliases.filter((a) => a.replace(/^[1-3]\s+/, '').length <= 3))
);

const BOOK_BY_ALIAS = new Map();
const BOOK_BY_NAME = new Map();
for (const book of RVR1960_BOOKS) {
  BOOK_BY_NAME.set(book.name, book);
  for (const alias of book.aliases) {
    BOOK_BY_ALIAS.set(alias, book);
  }
}

const ALL_ALIASES_SORTED = Array.from(BOOK_BY_ALIAS.keys()).sort((a, b) => b.length - a.length);
const BOOK_PATTERN = ALL_ALIASES_SORTED
  .map((a) => a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'))
  .join('|');

// Spoken Spanish number words up to 176 (covers Psalms 150 chapters and Psalm 119:176)
const UNITS_MAP = {
  uno: 1, un: 1, una: 1, primero: 1, primer: 1, primera: 1,
  dos: 2, segundo: 2, segunda: 2,
  tres: 3, tercero: 3, tercer: 3, tercera: 3,
  cuatro: 4, cuarto: 4, cuarta: 4,
  cinco: 5, quinto: 5, quinta: 5,
  seis: 6, sexto: 6, sexta: 6,
  siete: 7, septimo: 7, septima: 7,
  ocho: 8, octavo: 8, octava: 8,
  nueve: 9, noveno: 9, novena: 9,
  diez: 10, decimo: 10, decima: 10,
  once: 11, doce: 12, trece: 13, catorce: 14, quince: 15,
  dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19,
  veinte: 20, veintiuno: 21, veintiun: 21, veintiuna: 21,
  veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25,
  veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29,
};

const TENS_MAP = {
  treinta: 30,
  cuarenta: 40,
  cincuenta: 50,
  sesenta: 60,
  setenta: 70,
  ochenta: 80,
  noventa: 90,
};

// Reject trailing non-Bible nouns in bare "Book N M" shorthand (e.g. "Juan 2 años", "Pedro 3 veces")
const NON_VERSE_FOLLOWERS_RE =
  /^\s*(?:anos|ano|dias|dia|horas|hora|minutos|minuto|segundos|segundo|veces|vez|personas|hermanos|iglesias|meses|mes|semanas|semana|dolares|pesos|bolivares|metros|kilometros|por\s+ciento|%)/i;

const NUMBERED_BOOK_CORES =
  '(?:samuel|sam|reyes|re|cronicas|cron|cro|cr|corintios|cor|co|tesalonicenses|tes|ts|timoteo|tim|ti|pedro|ped|pe|juan|jn)';

const ORDINAL_1_RE = new RegExp(
  `\\b(?:1ra|1era|1ro|1ero|1er|1a|1ª|1°|primera|primero|primer|i)\\s+(?:(?:libro|carta|epistola)\\s+)?(?:(?:a\\s+los|a\\s+la|a|de|del|segun|san)\\s+)*(${NUMBERED_BOOK_CORES})\\b`,
  'gi'
);
const ORDINAL_2_RE = new RegExp(
  `\\b(?:2da|2do|2a|2ª|2°|segunda|segundo|ii)\\s+(?:(?:libro|carta|epistola)\\s+)?(?:(?:a\\s+los|a\\s+la|a|de|del|segun|san)\\s+)*(${NUMBERED_BOOK_CORES})\\b`,
  'gi'
);
const ORDINAL_3_RE =
  /\b(?:3ra|3ro|3er|3a|3ª|3°|tercera|tercero|tercer|iii)\s+(?:(?:libro|carta|epistola)\s+)?(?:(?:a\s+los|a\s+la|a|de|del|segun|san)\s+)*(juan|jn)\b/gi;

// Also catch "1 de Juan", "2 de Corintios", "1 carta a los Corintios"
const DIGIT_OF_BOOK_RE = new RegExp(
  `\\b([1-3])\\s+(?:(?:libro|carta|epistola)\\s+)?(?:(?:a\\s+los|a\\s+la|a|de|del|san)\\s+)+(${NUMBERED_BOOK_CORES})\\b`,
  'gi'
);

// Rewrite inverted spoken Spanish phrasing: "capítulo 8 de Romanos, versículo 28" -> "romanos capitulo 8, versiculo 28"
const INVERTED_CHAPTER_OF_BOOK_RE = new RegExp(
  `\\b(?:capitulo|cap\\.?)\\s+((?:\\d{1,3}|[a-z]+(?:\\s+y\\s+[a-z]+)?(?:\\s+[a-z]+)?))\\s+(?:de\\s+(?:la\\s+carta\\s+a\\s+los\\s+|la\\s+epistola\\s+a\\s+los\\s+|el\\s+libro\\s+de\\s+|san\\s+)?|del\\s+(?:libro\\s+de\\s+|evangelio\\s+de\\s+|profeta\\s+)?)(${BOOK_PATTERN})\\b`,
  'gi'
);

export function stripAccents(str = '') {
  return String(str).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Normalizes spoken Spanish book prefixes and punctuation while keeping natural word boundaries.
 */
export function preprocessSermonText(raw = '') {
  let text = stripAccents(String(raw || ''))
    .toLowerCase()
    .replace(/[–—−]/g, '-')
    .replace(/[«»“”"()[\]]/g, ' ')
    .replace(/\b(?:evangelio\s+(?:de|segun)\s+)?san\s+(mateo|marcos|lucas|juan)\b/g, '$1')
    .replace(/\bevangelio\s+(?:de|segun)\s+(mateo|marcos|lucas|juan)\b/g, '$1')
    .replace(/\blibro\s+de\s+los\s+salmos\b/g, 'salmos')
    .replace(/\bcantar\s+de\s+los\s+cantares\b/g, 'cantares')
    .replace(/\bhechos\s+de\s+los\s+apostoles\b/g, 'hechos')
    .replace(ORDINAL_1_RE, '1 $1')
    .replace(ORDINAL_2_RE, '2 $1')
    .replace(ORDINAL_3_RE, '3 $1')
    .replace(DIGIT_OF_BOOK_RE, '$1 $2')
    .replace(/\bapocalipsis\s+de\s+juan\b/g, 'apocalipsis')
    .replace(INVERTED_CHAPTER_OF_BOOK_RE, '$2 capitulo $1')
    .replace(/\s+/g, ' ')
    .trim();
  return text;
}

/**
 * Parses one Spanish number (digits or spoken words, 1..176) starting at `idx` in `str`.
 * Returns `{ value, endIndex }` or `null`.
 */
export function parseSpanishNumberAt(str, startIdx = 0) {
  let i = startIdx;
  while (i < str.length && str[i] === ' ') i += 1;
  const slice = str.slice(i);

  // 1. Numeric digits
  const digitMatch = slice.match(/^(\d{1,3})\b/);
  if (digitMatch) {
    const val = Number(digitMatch[1]);
    if (val >= 1 && val <= 176) {
      return { value: val, endIndex: i + digitMatch[0].length, isSpoken: false };
    }
    return null;
  }

  // 2. Spoken hundreds: "cien" | "ciento ..."
  const hundredMatch = slice.match(/^(ciento|cien)\b/);
  if (hundredMatch) {
    let end = i + hundredMatch[0].length;
    if (hundredMatch[1] === 'cien') {
      return { value: 100, endIndex: end, isSpoken: true };
    }
    const rest = parseUnder100At(str, end);
    if (rest && 100 + rest.value <= 176) {
      return { value: 100 + rest.value, endIndex: rest.endIndex, isSpoken: true };
    }
    return { value: 100, endIndex: end, isSpoken: true };
  }

  return parseUnder100At(str, i);
}

function parseUnder100At(str, startIdx) {
  let i = startIdx;
  while (i < str.length && str[i] === ' ') i += 1;
  const slice = str.slice(i);

  // "diez y seis" .. "diez y nueve" or "veinte y uno" .. "veinte y nueve"
  const splitTeenMatch = slice.match(/^(diez|veinte)\s+y\s+(uno|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)\b/);
  if (splitTeenMatch) {
    const base = splitTeenMatch[1] === 'diez' ? 10 : 20;
    const unit = UNITS_MAP[splitTeenMatch[2]] || 0;
    return { value: base + unit, endIndex: i + splitTeenMatch[0].length, isSpoken: true };
  }

  // Tens ("treinta" .. "noventa") with optional "y <unit>"
  const wordMatch = slice.match(/^([a-z]+)\b/);
  if (!wordMatch) return null;
  const w = wordMatch[1];

  if (Object.prototype.hasOwnProperty.call(TENS_MAP, w)) {
    const base = TENS_MAP[w];
    let end = i + w.length;
    const afterTen = str.slice(end).match(/^\s+y\s+(uno|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)\b/);
    if (afterTen) {
      return { value: base + UNITS_MAP[afterTen[1]], endIndex: end + afterTen[0].length, isSpoken: true };
    }
    return { value: base, endIndex: end, isSpoken: true };
  }

  if (Object.prototype.hasOwnProperty.call(UNITS_MAP, w)) {
    return { value: UNITS_MAP[w], endIndex: i + w.length, isSpoken: true };
  }

  return null;
}

function skipMatching(str, idx, re) {
  const m = str.slice(idx).match(re);
  return m ? idx + m[0].length : idx;
}

/**
 * Parses one or more verse specifications (single verse, ranges "1-3", "del 1 al 3",
 * "desde el 1 hasta el 5", "1 y 2", "1, 2 y 3", or comma-separated non-adjacent verses "16, 18")
 * starting at `startIdx`. Returns `{ specs: [{ start, end }], endIndex }`.
 */
function parseVerseListAt(str, startIdx) {
  let idx = startIdx;
  const specs = [];

  // Optional leading range introducers: "del", "desde el", "desde", "el", "los"
  let hadRangePrefix = false;
  const lead = str.slice(idx).match(/^\s*(?:(?:desde\s+el|desde\s+los|desde|del|de\s+los|de\s+el)\s+)/);
  if (lead) {
    hadRangePrefix = true;
    idx += lead[0].length;
    // Allow "del versiculo 1 al 3"
    idx = skipMatching(str, idx, /^(?:versiculos?|versos?|vv?\.?)\s+(?:el\s+)?/);
  }

  const first = parseSpanishNumberAt(str, idx);
  if (!first) return null;
  idx = first.endIndex;

  // Check if followed by a range connector: "-", "al", "a", "hasta el", "hasta", "al versiculo"
  const rangeConn = str.slice(idx).match(
    /^\s*(?:-|al\s+(?:versiculo|verso)?\s*|hasta\s+(?:el\s+)?(?:versiculo|verso)?\s*|a\s+(?:los?\s+)?(?:versiculo|verso)?\s*)/
  );
  if (rangeConn) {
    const afterConnIdx = idx + rangeConn[0].length;
    const second = parseSpanishNumberAt(str, afterConnIdx);
    if (second && second.value >= first.value) {
      specs.push({ start: first.value, end: second.value });
      idx = second.endIndex;
      // Optional "en adelante"
      idx = skipMatching(str, idx, /^\s*en\s+adelante\b/);
      return { specs, endIndex: idx };
    }
  }

  // If no explicit range connector, check for enumerated list: "1, 2 y 3" or "5 y 6" or "16, 18"
  const collected = [first.value];
  while (true) {
    const sep = str.slice(idx).match(/^\s*(?:,|y\s+(?:el\s+)?(?:versiculo\s+|verso\s+)?)/);
    if (!sep) break;
    const nextIdx = idx + sep[0].length;
    // Don't swallow a new chapter keyword ("y capitulo 9")
    if (/^\s*(?:capitulo|cap\.?)\b/.test(str.slice(nextIdx))) break;
    const nextNum = parseSpanishNumberAt(str, nextIdx);
    if (!nextNum) break;
    // Only merge ascending verse numbers to avoid eating unrelated numbers
    if (nextNum.value <= collected[collected.length - 1] || nextNum.value > 176) break;
    // Guard against "y uno" in normal prose like "versículo 5 y una cosa más"
    if (nextNum.isSpoken && nextNum.value === 1 && /^\s+y\s+un(?:a)?\b/.test(sep[0] + str.slice(nextIdx, nextNum.endIndex))) {
      break;
    }
    collected.push(nextNum.value);
    idx = nextNum.endIndex;
  }

  // Collapse consecutive numbers into clean ranges (e.g. [1,2,3] -> 1-3, [5,6] -> 5-6, [16,18] -> 16 & 18)
  if (collected.length === 1) {
    specs.push({ start: collected[0], end: collected[0] });
  } else {
    let runStart = collected[0];
    let runEnd = collected[0];
    for (let k = 1; k < collected.length; k += 1) {
      if (collected[k] === runEnd + 1) {
        runEnd = collected[k];
      } else {
        specs.push({ start: runStart, end: runEnd });
        runStart = collected[k];
        runEnd = collected[k];
      }
    }
    specs.push({ start: runStart, end: runEnd });
  }

  // Optional "en adelante"
  idx = skipMatching(str, idx, /^\s*en\s+adelante\b/);
  return { specs, endIndex: idx, hadRangePrefix };
}

function formatCitation(bookName, chapter, startVerse = null, endVerse = null) {
  if (startVerse === null) return `${bookName} ${chapter}`;
  if (endVerse && endVerse > startVerse) return `${bookName} ${chapter}:${startVerse}-${endVerse}`;
  return `${bookName} ${chapter}:${startVerse}`;
}

/**
 * Parses the chapter/verse tail immediately after a matched book.
 * Returns `{ citations: string[], chapter: number, endIndex: number }` or `null`.
 */
function parseTailAfterBook(str, startIdx, book, isShortAbbr) {
  let idx = startIdx;

  // Optional punctuation / abbreviation dot / connector words between book and chapter:
  // "Apoc. 21:4", "Romanos, en su capítulo 8", "Salmos, capítulo 23", "Juan en el 3:16"
  const bridge = str.slice(idx).match(
    /^\s*\.?\s*(?:,?\s*(?:en\s+(?:su|el)\s+|su\s+|el\s+)?)?(capitulo|cap\.?)?\s*/
  );
  const hasExplicitChapterWord = Boolean(bridge?.[1]);
  const bridgeEnd = idx + (bridge ? bridge[0].length : 0);

  // Special case 1: Single-chapter book directly followed by "versículo(s) ..."
  // e.g. "Judas versículo 24", "Filemón, versículos del 4 al 7"
  if (book.chapters === 1 && !hasExplicitChapterWord) {
    const directVerseIntro = str.slice(idx).match(
      /^\s*,?\s*(?:en\s+(?:el|los)\s+)?(?:versiculos?|versos?|vv?\.?)\s*/
    );
    if (directVerseIntro) {
      const parsed = parseVerseListAt(str, idx + directVerseIntro[0].length);
      if (parsed) {
        return {
          citations: parsed.specs.map((s) => formatCitation(book.name, 1, s.start, s.end)),
          chapter: 1,
          endIndex: parsed.endIndex,
        };
      }
    }
  }

  // For short abbreviations ("is", "am", "ro", "pr", "ef", "ap", "jn", etc.) require strict punctuation or explicit chapter/verse markers
  // so common words like "am" or "is" or "pr" never trigger false positives.
  if (isShortAbbr && !hasExplicitChapterWord) {
    const strictCheck = str.slice(idx).match(/^\s*\.?\s*\d{1,3}\s*(?::|\.|,\s*(?:\d|vers))/);
    if (!strictCheck) return null;
    idx = skipMatching(str, idx, /^\s*\.\s*/);
  } else {
    idx = bridgeEnd;
  }

  // Parse chapter number
  const chapNum = parseSpanishNumberAt(str, idx);
  if (!chapNum) return null;

  // Special case 2: Single-chapter book with bare verse number ("Judas 24", "Judas 24-25")
  if (book.chapters === 1 && !hasExplicitChapterWord && chapNum.value > 1) {
    // Check if followed by colon (impossible for 1-chapter book unless invalid -> reject!)
    if (/^\s*:/.test(str.slice(chapNum.endIndex))) return null;
    if (NON_VERSE_FOLLOWERS_RE.test(str.slice(chapNum.endIndex))) return null;
    const parsed = parseVerseListAt(str, idx);
    if (parsed) {
      return {
        citations: parsed.specs.map((s) => formatCitation(book.name, 1, s.start, s.end)),
        chapter: 1,
        endIndex: parsed.endIndex,
      };
    }
    return null;
  }

  // Validate chapter against RVR1960 book chapter bounds
  if (chapNum.value < 1 || chapNum.value > book.chapters) return null;
  idx = chapNum.endIndex;

  // Now check for verse separator after chapter:
  // A) Explicit verse word: ", versículo(s) ...", "verso(s) ...", "v. ...", "vv. ...", "del versículo ..."
  const explicitVerseIntro = str.slice(idx).match(
    /^\s*(?:,|;|:|\.)?\s*(?:(?:en\s+(?:el|los|su|sus)|y)\s+)?(?:(?:del|desde\s+el)\s+)?(?:versiculos?|versos?|vv?\.?)\s*/
  );
  if (explicitVerseIntro) {
    const vStart = idx + explicitVerseIntro[0].length;
    // Check if "del versiculo" was consumed so parseVerseListAt still handles range cleanly
    const parsed = parseVerseListAt(str, vStart);
    if (parsed) {
      return {
        citations: parsed.specs.map((s) => formatCitation(book.name, chapNum.value, s.start, s.end)),
        chapter: chapNum.value,
        endIndex: parsed.endIndex,
      };
    }
  }

  // B) Explicit colon or dot separator: "3:16", "3:16-18", "3:16 al 18", "3.16"
  const colonSep = str.slice(idx).match(/^\s*[:.]\s*/);
  if (colonSep) {
    const parsed = parseVerseListAt(str, idx + colonSep[0].length);
    if (parsed) {
      return {
        citations: parsed.specs.map((s) => formatCitation(book.name, chapNum.value, s.start, s.end)),
        chapter: chapNum.value,
        endIndex: parsed.endIndex,
      };
    }
  }

  // C) Comma or range introducer after chapter: "Romanos 8, 28", "Salmos 23, del 1 al 4", "Romanos 8 del 1 al 3"
  const commaOrRangeSep = str.slice(idx).match(/^\s*(?:,\s*(?:(?:del|desde\s+el)\s+)?|\s+(?:del|desde\s+el)\s+)/);
  if (commaOrRangeSep) {
    const isRangeIntro = /\b(?:del|desde\s+el)\b/.test(commaOrRangeSep[0]);
    const nextPos = idx + commaOrRangeSep[0].length;
    const parsed = parseVerseListAt(str, nextPos);
    if (parsed && !NON_VERSE_FOLLOWERS_RE.test(str.slice(parsed.endIndex))) {
      // If it was just a comma without "del", require either a range OR a clear verse number (not followed by non-verse unit)
      if (isRangeIntro || !parsed.specs.some((s) => s.start > 176)) {
        return {
          citations: parsed.specs.map((s) => formatCitation(book.name, chapNum.value, s.start, s.end)),
          chapter: chapNum.value,
          endIndex: parsed.endIndex,
        };
      }
    }
  }

  // D) Bare spoken shorthand without punctuation: "Juan tres dieciseis", "Juan 3 16", "Salmos 23 1 al 4"
  const spaceCheck = str.slice(idx).match(/^\s+/);
  if (spaceCheck) {
    const nextPos = idx + spaceCheck[0].length;
    // Do NOT trigger bare shorthand if the next word is "un"/"una" (e.g. "Salmo 23 una bendición")
    if (!/^(?:un|una)\b/.test(str.slice(nextPos))) {
      const parsed = parseVerseListAt(str, nextPos);
      if (parsed && !NON_VERSE_FOLLOWERS_RE.test(str.slice(parsed.endIndex))) {
        return {
          citations: parsed.specs.map((s) => formatCitation(book.name, chapNum.value, s.start, s.end)),
          chapter: chapNum.value,
          endIndex: parsed.endIndex,
        };
      }
    }
  }

  // E) Chapter-only citation when explicit ("Romanos capítulo 8", "Salmos 23", "Salmo 91")
  if (hasExplicitChapterWord || book.key === 'salmos') {
    if (!NON_VERSE_FOLLOWERS_RE.test(str.slice(idx))) {
      return {
        citations: [formatCitation(book.name, chapNum.value)],
        chapter: chapNum.value,
        endIndex: idx,
      };
    }
  }

  return null;
}

const BOOK_SCAN_RE = new RegExp(`(?<![a-z0-9])(${BOOK_PATTERN})(?![a-z0-9])`, 'g');
const ANAPHORIC_CHAPTER_RE =
  /(?<![a-z0-9])(?:capitulo|cap\.?)\s+/g;
const ANAPHORIC_VERSE_RE =
  /(?<![a-z0-9])(?:versiculos?|versos?|vv?\.?)\s+/g;

/**
 * Extracts all Spanish Bible citations from `text`, optionally leveraging `initialContext`
 * (`{ bookName, chapter }`) from previous live sermon chunks for follow-up mentions
 * like "ahora en el versículo 28" or "pasemos al capítulo 9, versículo 3".
 *
 * Returns `{ references: string[], context: { bookName, chapter } | null }`.
 */
export function extractBibleCitationsDetailed(text = '', initialContext = null) {
  const norm = preprocessSermonText(text);
  if (!norm) return { references: [], context: initialContext };

  const events = [];

  // 1. Collect all explicit Book + Chapter/Verse matches
  const coveredRanges = [];
  BOOK_SCAN_RE.lastIndex = 0;
  let m;
  while ((m = BOOK_SCAN_RE.exec(norm)) !== null) {
    const start = m.index;
    const matchedAlias = m[1].replace(/\s+/g, ' ').trim();
    const book = BOOK_BY_ALIAS.get(matchedAlias);
    if (!book) continue;
    // Skip if inside an already-matched citation span
    if (coveredRanges.some(([s, e]) => start >= s && start < e)) continue;
    const isShortAbbr = SHORT_ABBR_SET.has(matchedAlias);
    const tail = parseTailAfterBook(norm, start + m[0].length, book, isShortAbbr);
    if (tail && tail.citations.length > 0) {
      coveredRanges.push([start, tail.endIndex]);
      events.push({
        pos: start,
        kind: 'explicit',
        book,
        chapter: tail.chapter,
        citations: tail.citations,
      });
      BOOK_SCAN_RE.lastIndex = tail.endIndex;
    }
  }

  // 2. Collect anaphoric "capítulo X, versículo Y" (reuses latest active book)
  ANAPHORIC_CHAPTER_RE.lastIndex = 0;
  while ((m = ANAPHORIC_CHAPTER_RE.exec(norm)) !== null) {
    const start = m.index;
    if (coveredRanges.some(([s, e]) => start >= s && start < e)) continue;
    events.push({ pos: start, kind: 'anaphoric_chapter', matchEnd: start + m[0].length });
  }

  // 3. Collect anaphoric "versículo(s) X[-Y]" (reuses latest active book + chapter)
  ANAPHORIC_VERSE_RE.lastIndex = 0;
  while ((m = ANAPHORIC_VERSE_RE.exec(norm)) !== null) {
    const start = m.index;
    if (coveredRanges.some(([s, e]) => start >= s && start < e)) continue;
    events.push({ pos: start, kind: 'anaphoric_verse', matchEnd: start + m[0].length });
  }

  events.sort((a, b) => a.pos - b.pos);

  let activeCtx =
    initialContext?.bookName && BOOK_BY_NAME.has(initialContext.bookName)
      ? { book: BOOK_BY_NAME.get(initialContext.bookName), chapter: Number(initialContext.chapter) || 1 }
      : null;

  const seen = new Set();
  const references = [];
  const pushRef = (ref) => {
    const key = ref.toLowerCase();
    if (!seen.has(key) && references.length < 24) {
      seen.add(key);
      references.push(ref);
    }
  };

  for (const ev of events) {
    if (ev.kind === 'explicit') {
      activeCtx = { book: ev.book, chapter: ev.chapter };
      for (const c of ev.citations) pushRef(c);
    } else if (ev.kind === 'anaphoric_chapter' && activeCtx?.book) {
      const tail = parseTailAfterBook(norm, ev.pos, activeCtx.book, false);
      if (tail && tail.citations.length > 0) {
        activeCtx = { book: activeCtx.book, chapter: tail.chapter };
        coveredRanges.push([ev.pos, tail.endIndex]);
        for (const c of tail.citations) pushRef(c);
      }
    } else if (ev.kind === 'anaphoric_verse' && activeCtx?.book && activeCtx?.chapter) {
      if (coveredRanges.some(([s, e]) => ev.pos >= s && ev.pos < e)) continue;
      const parsed = parseVerseListAt(norm, ev.matchEnd);
      if (parsed && parsed.specs.length > 0) {
        coveredRanges.push([ev.pos, parsed.endIndex]);
        for (const s of parsed.specs) {
          pushRef(formatCitation(activeCtx.book.name, activeCtx.chapter, s.start, s.end));
        }
      }
    }
  }

  return {
    references,
    context: activeCtx ? { bookName: activeCtx.book.name, chapter: activeCtx.chapter } : null,
  };
}

export function extractBibleReferences(text = '', initialContext = null) {
  return extractBibleCitationsDetailed(text, initialContext).references;
}

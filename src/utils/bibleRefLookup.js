// Pure 66-book RVR1960 Spanish Bible citation-to-selection lookup (no JSON import needed,
// keeping MultiBibleCard's dynamic bible index chunk clean and enabling Node unit tests).

const BOOK_ENTRIES = [
  ['genesis', 'Génesis', 'Libro del Génesis'],
  ['exodo', 'Éxodo', 'Libro del Éxodo'],
  ['levitico', 'Levítico', 'Libro del Levítico'],
  ['numeros', 'Números', 'Libro de los Números'],
  ['deuteronomio', 'Deuteronomio', 'Libro del Deuteronomio'],
  ['josue', 'Josué', 'Libro de Josué'],
  ['jueces', 'Jueces', 'Libro de los Jueces'],
  ['rut', 'Rut', 'Libro de Rut'],
  ['1_samuel', '1 Samuel', 'Primer Libro de Samuel'],
  ['2_samuel', '2 Samuel', 'Segundo Libro de Samuel'],
  ['1_reyes', '1 Reyes', 'Primer Libro de los Reyes'],
  ['2_reyes', '2 Reyes', 'Segundo Libro de los Reyes'],
  ['1_cronicas', '1 Crónicas', 'Primer Libro de las Crónicas'],
  ['2_cronicas', '2 Crónicas', 'Segundo Libro de las Crónicas'],
  ['esdras', 'Esdras', 'Libro de Esdras'],
  ['nehemias', 'Nehemías', 'Libro de Nehemías'],
  ['ester', 'Ester', 'Libro de Ester'],
  ['job', 'Job', 'Libro de Job'],
  ['salmos', 'Salmos', 'Libro de los Salmos'],
  ['proverbios', 'Proverbios', 'Libro de los Proverbios'],
  ['eclesiastes', 'Eclesiastés', 'Libro del Eclesiastés'],
  ['cantares', 'Cantares', 'Cantar de los Cantares'],
  ['isaias', 'Isaías', 'Libro de Isaías'],
  ['jeremias', 'Jeremías', 'Libro de Jeremías'],
  ['lamentaciones', 'Lamentaciones', 'Libro de las Lamentaciones'],
  ['ezequiel', 'Ezequiel', 'Libro de Ezequiel'],
  ['daniel', 'Daniel', 'Libro de Daniel'],
  ['oseas', 'Oseas', 'Libro de Oseas'],
  ['joel', 'Joel', 'Libro de Joel'],
  ['amos', 'Amós', 'Libro de Amós'],
  ['abdias', 'Abdías', 'Libro de Abdías'],
  ['jonas', 'Jonás', 'Libro de Jonás'],
  ['miqueas', 'Miqueas', 'Libro de Miqueas'],
  ['nahum', 'Nahúm', 'Libro de Nahúm'],
  ['habacuc', 'Habacuc', 'Libro de Habacuc'],
  ['sofonias', 'Sofonías', 'Libro de Sofonías'],
  ['hageo', 'Hageo', 'Libro de Hageo'],
  ['zacarias', 'Zacarías', 'Libro de Zacarías'],
  ['malaquias', 'Malaquías', 'Libro de Malaquías'],
  ['mateo', 'Mateo', 'Evangelio según San Mateo'],
  ['marcos', 'Marcos', 'Evangelio según San Marcos'],
  ['lucas', 'Lucas', 'Evangelio según San Lucas'],
  ['juan', 'Juan', 'Evangelio según San Juan'],
  ['hechos', 'Hechos', 'Hechos de los Apóstoles'],
  ['romanos', 'Romanos', 'Epístola a los Romanos'],
  ['1_corintios', '1 Corintios', 'Primera Epístola a los Corintios'],
  ['2_corintios', '2 Corintios', 'Segunda Epístola a los Corintios'],
  ['galatas', 'Gálatas', 'Epístola a los Gálatas'],
  ['efesios', 'Efesios', 'Epístola a los Efesios'],
  ['filipenses', 'Filipenses', 'Epístola a los Filipenses'],
  ['colosenses', 'Colosenses', 'Epístola a los Colosenses'],
  ['1_tesalonicenses', '1 Tesalonicenses', 'Primera Epístola a los Tesalonicenses'],
  ['2_tesalonicenses', '2 Tesalonicenses', 'Segunda Epístola a los Tesalonicenses'],
  ['1_timoteo', '1 Timoteo', 'Primera Epístola a Timoteo'],
  ['2_timoteo', '2 Timoteo', 'Segunda Epístola a Timoteo'],
  ['tito', 'Tito', 'Epístola a Tito'],
  ['filemon', 'Filemón', 'Epístola a Filemón'],
  ['hebreos', 'Hebreos', 'Epístola a los Hebreos'],
  ['santiago', 'Santiago', 'Epístola de Santiago'],
  ['1_pedro', '1 Pedro', 'Primera Epístola de San Pedro'],
  ['2_pedro', '2 Pedro', 'Segunda Epístola de San Pedro'],
  ['1_juan', '1 Juan', 'Primera Epístola de San Juan'],
  ['2_juan', '2 Juan', 'Segunda Epístola de San Juan'],
  ['3_juan', '3 Juan', 'Tercera Epístola de San Juan'],
  ['judas', 'Judas', 'Epístola de San Judas'],
  ['apocalipsis', 'Apocalipsis', 'Libro del Apocalipsis'],
];

function normalize(str = '') {
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const BOOK_LOOKUP = new Map();
for (const [key, shortTitle, title] of BOOK_ENTRIES) {
  BOOK_LOOKUP.set(normalize(shortTitle), key);
  BOOK_LOOKUP.set(normalize(title), key);
  BOOK_LOOKUP.set(normalize(key.replace(/_/g, ' ')), key);
}
BOOK_LOOKUP.set('salmo', 'salmos');
BOOK_LOOKUP.set('cantar de los cantares', 'cantares');
BOOK_LOOKUP.set('hechos de los apostoles', 'hechos');

/**
 * Resolves a Spanish Bible citation like "Romanos 8:28", "Salmos 23:1-4", or "Salmos 23"
 * into `{ book, chapter, verse }` compatible with `MultiBibleCard`'s `initialSelection`.
 */
export function parseBibleCitationToSelection(citation = '') {
  const raw = normalize(citation);
  if (!raw) return null;
  const match = raw.match(/^([1-3]?\s*[a-z]+(?:\s+[a-z]+)*)\s+(\d{1,3})(?::(\d{1,3}))?/);
  if (!match) return null;
  const bookName = match[1].replace(/\s+/g, ' ').trim();
  const bookKey = BOOK_LOOKUP.get(bookName);
  if (!bookKey) return null;
  const chapter = Math.max(1, Number(match[2]) || 1);
  const verse = Math.max(1, Number(match[3]) || 1);
  return { book: bookKey, chapter, verse };
}

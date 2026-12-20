import { defaultProgramas } from './data/defaultProgramas.js';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const clone = (value) => JSON.parse(JSON.stringify(value));

export function validateProgramasDocument(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Schedule document must be an object');
  if (!Array.isArray(input.programs)) throw new Error('programs must be an array');
  const ids = new Set();
  const programs = input.programs.map((program, index) => {
    if (!program || typeof program !== 'object') throw new Error(`Program ${index + 1} must be an object`);
    const id = String(program.id || '').trim();
    const name = String(program.name || '').trim();
    if (!id) throw new Error(`Program ${index + 1} is missing id`);
    if (!name) throw new Error(`Program ${id} is missing name`);
    if (ids.has(id)) throw new Error(`Duplicate program id: ${id}`);
    ids.add(id);
    if (!Array.isArray(program.slots)) throw new Error(`Program ${id} must include a slots array`);
    const slots = program.slots.map((slot) => {
      const day = Number(slot?.day);
      const time = String(slot?.time || '');
      const duration = Number(slot?.duration);
      if (!Number.isInteger(day) || day < 0 || day > 6) throw new Error(`Program ${id} has an invalid day`);
      if (!TIME_RE.test(time)) throw new Error(`Program ${id} has invalid time ${time}`);
      if (!Number.isFinite(duration) || duration < 5 || duration > 1440) throw new Error(`Program ${id} has invalid duration`);
      return { day, time, duration: Math.round(duration) };
    }).sort((a, b) => a.day - b.day || a.time.localeCompare(b.time));
    return {
      id,
      name,
      type: program.type === 'special' ? 'special' : 'regular',
      header: String(program.header || ''),
      description: String(program.description || ''),
      conductor: String(program.conductor || ''),
      whatsapp: String(program.whatsapp || ''),
      instagram: String(program.instagram || ''),
      image: String(program.image || ''),
      images: Array.isArray(program.images) ? program.images.map(String).filter(Boolean) : [],
      ads: Array.isArray(program.ads) ? clone(program.ads) : [],
      slots,
      active: program.active !== false,
      startDate: program.startDate ? String(program.startDate) : undefined,
      endDate: program.endDate ? String(program.endDate) : undefined,
    };
  });
  return {
    version: 1,
    timezone: 'America/Caracas',
    updatedAt: new Date().toISOString(),
    programs,
  };
}

export function seedProgramasDocument() {
  return validateProgramasDocument(clone(defaultProgramas));
}

export function flattenProgramas(document) {
  return document.programs.filter((p) => p.active !== false).flatMap((program) =>
    program.slots.map((slot) => ({
      day: slot.day,
      time: slot.time,
      duration: slot.duration,
      image: program.image,
      images: program.images?.length ? program.images : undefined,
      name: program.name,
      header: program.header,
      footer: program.description,
      conductor: program.conductor || undefined,
      whatsapp: program.whatsapp || undefined,
      instagram: program.instagram || undefined,
      ads: program.ads?.length ? clone(program.ads) : undefined,
      programId: program.id,
      startDate: program.startDate,
      endDate: program.endDate,
    }))
  );
}

const absolute = (value, base) => {
  if (!value || !base || !value.startsWith('/')) return value;
  return `${base}${value}`;
};

export function withAbsoluteAssets(document, assetBaseUrl) {
  const base = String(assetBaseUrl || '').replace(/\/$/, '');
  const copy = clone(document);
  for (const program of copy.programs) {
    program.image = absolute(program.image, base);
    program.images = (program.images || []).map((src) => absolute(src, base));
    program.ads = (program.ads || []).map((ad) => ({
      ...ad,
      src: absolute(ad.src, base),
      poster: absolute(ad.poster, base),
    }));
  }
  return copy;
}

export function currentProgram(document, date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Caracas', hour12: false, weekday: 'short', hour: '2-digit', minute: '2-digit',
  }).formatToParts(date).map((p) => [p.type, p.value]));
  const day = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[parts.weekday];
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  return flattenProgramas(document).find((item) => {
    if (item.day !== day) return false;
    const [h, m] = item.time.split(':').map(Number);
    const start = h * 60 + m;
    return minutes >= start && minutes < start + item.duration;
  }) || null;
}

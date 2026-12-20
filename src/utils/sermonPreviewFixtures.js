// Local DEV-only fixtures for inspecting all Sermón Pastoral listener views before deployment.
// Completely unused in production builds (`import.meta.env.DEV` guard in App.jsx).

export const SERMON_PROGRAM_PREVIEW = {
  day: 0,
  time: '11:00',
  duration: 60,
  image: '/programs/regular/SermonPastoral.webp',
  name: 'Sermón Pastoral',
  header: 'Estás en sintonía de',
  footer:
    'Palabra y enseñanza pastoral en vivo desde Iglesia Evangélica Hermón con el Pastor Nelgar Rondón · Transcripción en vivo disponible',
  conductor: 'Pastor Nelgar Rondón',
  programId: 'sermon-pastoral',
};

const LIVE_SEGMENTS = [
  {
    id: 'seg_1',
    index: 0,
    timestamp: '2026-12-20T15:02:00.000Z',
    elapsedSec: 120,
    text: 'Muy buenos días, amada iglesia y oyentes de Radio Hermón 95.3 FM. Qué bendición compartir la Palabra de Dios en este domingo. Hoy quiero que abramos nuestras Biblias en Romanos 8:28.',
    references: ['Romanos 8:28'],
  },
  {
    id: 'seg_2',
    index: 1,
    timestamp: '2026-12-20T15:04:20.000Z',
    elapsedSec: 260,
    text: 'El apóstol Pablo nos recuerda que a los que aman a Dios, todas las cosas les ayudan a bien. No significa que todo proceso sea fácil, sino que la mano fiel del Señor sostiene cada paso.',
    references: [],
  },
  {
    id: 'seg_3',
    index: 2,
    timestamp: '2026-12-20T15:06:40.000Z',
    elapsedSec: 400,
    text: 'Por eso el salmista declara con certeza en Salmos 23:1-4 que Jehová es nuestro pastor y aunque andemos en valle de sombra, Su vara y Su cayado nos infundirán aliento. También meditemos en Juan 14:27: la paz que Cristo da no es como la que el mundo ofrece.',
    references: ['Salmos 23:1-4', 'Juan 14:27'],
  },
];

export const LIVE_SERMON_PREVIEW = {
  id: 'sermon_preview_live',
  programId: 'sermon-pastoral',
  title: 'Sermón Pastoral · 20 dic 2026',
  preacher: 'Pastor Nelgar Rondón',
  status: 'live',
  autoStarted: true,
  startedAt: '2026-12-20T15:00:00.000Z',
  endedAt: null,
  durationSec: 400,
  segments: LIVE_SEGMENTS,
  fullText: LIVE_SEGMENTS.map((s) => s.text).join('\n\n'),
  summary: '',
  keyPoints: [],
  scriptures: ['Romanos 8:28', 'Salmos 23:1-4', 'Juan 14:27'],
};

export const SAVED_SERMON_PREVIEW = {
  ...LIVE_SERMON_PREVIEW,
  id: 'sermon_preview_saved',
  status: 'ready',
  endedAt: '2026-12-20T15:58:00.000Z',
  durationSec: 3480,
  summary:
    'El Pastor Nelgar Rondón enseñó sobre cómo mantener una fe serena y confiada aun en temporadas de incertidumbre, recordando que Dios obra con propósito en la vida de quienes le aman y concede una paz que supera cualquier circunstancia.',
  keyPoints: [
    'Dios transforma cada proceso en propósito para quienes le aman (Romanos 8:28).',
    'La compañía del Buen Pastor quita el temor en los valles difíciles (Salmos 23:1-4).',
    'La paz de Cristo es un regalo permanente para el corazón creyente (Juan 14:27).',
  ],
};

export function getDevPreviewConfig() {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('preview');
  if (!mode || !mode.startsWith('sermon')) return null;
  const theme = params.get('theme'); // 'light' | 'dark' | null
  return { mode, theme };
}

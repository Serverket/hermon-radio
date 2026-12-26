import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import pkg from '../package.json';
import { subscribeOverlay, getOverlay, postOverlayAction, authCheck } from './overlayClient';
import CustomPlayer from './CustomPlayer';
import DonationInfo from './DonationInfo';
import ImageModal from './components/ImageModal';
import BibleModal from './components/BibleModal';
import ScheduleModal from './components/ScheduleModal';
import Slideshow from './components/Slideshow';
import AnimatedBackground from './components/AnimatedBackground';
import InstallBanner from './components/InstallBanner';
import UpdateBanner from './components/UpdateBanner';
import AdminBroadcastDock from './components/AdminBroadcastDock';
import WhepLivePlayer from './components/WhepLivePlayer';
import ProgramAdsPanel from './components/ProgramAdsPanel';
import ProgramContactActions from './components/ProgramContactActions';
import LinkedProgramText from './components/LinkedProgramText';
import ScriptureOverlayCard from './components/ScriptureOverlayCard';
import SermonTranscriptPanel, { FullscreenTranscriptRibbon } from './components/SermonTranscriptPanel';
import {
  fetchSermonTranscript,
  fetchSermonTranscriptById,
  subscribeSermonTranscript,
} from './sermonTranscriptClient';
import {
  getDevPreviewConfig,
  LIVE_SERMON_PREVIEW,
  SAVED_SERMON_PREVIEW,
  SERMON_PROGRAM_PREVIEW,
} from './utils/sermonPreviewFixtures';
import {
  getRecordings,
  startRecording as apiStartRecording,
  stopRecording as apiStopRecording,
  updateRecording as apiUpdateRecording,
  deleteRecording as apiDeleteRecording,
  requestDownloadUrl as apiRequestDownloadUrl,
  subscribeRecordings,
} from './recordingsClient';
import { DEFAULT_OVERLAY, normalizeOverlayState } from './utils/overlayDefaults';
import { isBibleOverlayText } from './utils/biblePassage';
import { buildYoutubeEmbedUrl, getOverlayDisplayLabel, isVideoOverlayType } from './utils/vdoUrl';
import { DEFAULT_POSTER_THEME, extractPosterTheme, applyPosterTheme } from './utils/posterTheme';
import { getDailyVerse } from './utils/dailyVerse';
import { copyTextSafe } from './utils/clipboard';
import { normalizeProgramAds } from './utils/programAds';
import useProgramSchedule from './hooks/useProgramSchedule';
import { putProgramas } from './programasClient';
import { getProgramContactConfig } from './utils/programContact';
import {
  ShareIcon,
  HeartIcon,
  MoonIcon,
  SunIcon,
  BookIcon,
  CalendarIcon,
  LockIcon,
  CloseIcon,
  ZoomIcon,
  FacebookIcon,
  InstagramIcon,
  CheckIcon,
} from './components/Icons';
import './styles/tailwind.css';
import Footer from './Footer';
import moment from 'moment';
import 'aos/dist/aos.css';
import AOS from 'aos';

const formatSlotRange = (time, duration) => {
  if (!time || !duration) return null;
  const start = moment(time, 'HH:mm');
  const end = start.clone().add(duration, 'minutes');
  return `${start.format('h:mm A')} – ${end.format('h:mm A')}`;
};

/**
 * Schedule configuration for program images, advertisements, and static side-panel banners.
 * - Any entry may declare `ads: [{ type: 'image' | 'video', src, poster, title, subtitle, badge, url, linkLabel }]`
 *   (videos always start muted by default so they never collide with the live audio stream).
 * - Any entry with a contact phone (`whatsapp: '+58 ...'` or a Venezuelan mobile number inside `footer`)
 *   automatically enables WhatsApp CTAs: listener comment composer for all programs with a phone, plus
 *   sponsorship contact CTA for programs without active sponsors.
 */
const imageSchedule = [
  // Monday
  { day: 1, time: '06:00', duration: 60, image: '/programs/regular/DesayunoEspiritual.webp', name: 'Desayuno Espiritual', header: 'Estás en sintonía de', footer: 'Vivencias, reflexiones y meditaciones a través de la palabra de Dios', whatsapp: '+58 424-384-9175' },
  { day: 1, time: '09:00', duration: 120, image: '/programs/regular/LasSagradasEscrituras.webp', name: 'Escudriñando Las Sagradas Escrituras', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!' },
  { day: 1, time: '13:00', duration: 120, image: '/programs/regular/Diosysusmaravillas.webp', name: 'Dios y sus maravillas', header: 'Estás en sintonía de', footer: 'Charlas | Reflexiones | Tips médicos | Música en vivo' },
  { day: 1, time: '15:00', duration: 60, image: '/programs/regular/ElClamordeMiPueblo.webp', name: 'El Clamor de Mi Pueblo', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!' },

  // Tuesday
  { day: 2, time: '06:00', duration: 60, image: '/programs/regular/DesayunoEspiritual.webp', name: 'Desayuno Espiritual', header: 'Estás en sintonía de', footer: 'Vivencias, reflexiones y meditaciones a través de la palabra de Dios', whatsapp: '+58 424-384-9175' },
  { day: 2, time: '09:00', duration: 120, image: '/programs/regular/LasSagradasEscrituras.webp', name: 'Escudriñando Las Sagradas Escrituras', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!' },
  { day: 2, time: '12:00', duration: 120, image: '/programs/regular/LaVozDeLaFederacion.webp', name: 'La Voz de la Federación de Iglesias "Hermón" de Venezuela', header: 'Estás en sintonía de', footer: 'Espacio informativo de opinión, entrevistas, música y el mensaje de la Palabra de Dios | Moderadores: Evang. Rafael Fleitas y Pastor José Miguel Sierra | Contacto: +58 424-329-3508' },
  { day: 2, time: '15:00', duration: 60, image: '/programs/regular/ElClamordeMiPueblo.webp', name: 'El Clamor de Mi Pueblo', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!' },
  { day: 2, time: '16:00', duration: 120, image: '/programs/regular/LaFevieneporeloír.webp', name: 'La Fe viene por el oír', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!' },

  // Wednesday
  { day: 3, time: '06:00', duration: 60, image: '/programs/regular/DesayunoEspiritual.webp', name: 'Desayuno Espiritual', header: 'Estás en sintonía de', footer: 'Vivencias, reflexiones y meditaciones a través de la palabra de Dios', whatsapp: '+58 424-384-9175' },
  { day: 3, time: '09:00', duration: 120, image: '/programs/regular/LasSagradasEscrituras.webp', name: 'Escudriñando Las Sagradas Escrituras', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!' },
  { day: 3, time: '11:00', duration: 60, image: '/programs/regular/Sumergidosensupresencia.webp', name: 'Sumergidos en Su Presencia', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!' },
  { day: 3, time: '13:00', duration: 120, image: '/programs/regular/PalabraSaludyVida.webp', name: 'Palabra, Salud y Vida', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!' },
  { day: 3, time: '15:00', duration: 60, image: '/programs/regular/ElClamordeMiPueblo.webp', name: 'El Clamor de Mi Pueblo', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!' },
  { day: 3, time: '16:00', duration: 120, image: '/programs/regular/Momentoscristianos.webp', name: 'Momentos Cristianos', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!', whatsapp: '+58 416-111-4425' },

  // Thursday
  { day: 4, time: '06:00', duration: 60, image: '/programs/regular/DesayunoEspiritual.webp', name: 'Desayuno Espiritual', header: 'Estás en sintonía de', footer: 'Vivencias, reflexiones y meditaciones a través de la palabra de Dios', whatsapp: '+58 424-384-9175' },
  { day: 4, time: '09:00', duration: 120, image: '/programs/regular/LasSagradasEscrituras.webp', name: 'Escudriñando Las Sagradas Escrituras', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!' },
  { day: 4, time: '11:00', duration: 120, image: '/programs/regular/BuenConsejoBiblico.webp', name: 'Un Buen Consejo Bíblico', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!' },
  { day: 4, time: '13:00', duration: 120, image: '/programs/regular/Mujeresdevaloryfe.webp', name: 'Mujeres de Valor y Fe', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!', whatsapp: '+58 414-052-6622' },
  { day: 4, time: '15:00', duration: 60, image: '/programs/regular/ElClamordeMiPueblo.webp', name: 'El Clamor de Mi Pueblo', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!' },
  { day: 4, time: '20:00', duration: 60, image: '/programs/regular/Horadeldiscipulado.webp', name: 'Hora del Discipulado', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!', whatsapp: '+58 424-398-6817' },

  // Friday
  { day: 5, time: '06:00', duration: 60, image: '/programs/regular/DesayunoEspiritual.webp', name: 'Desayuno Espiritual', header: 'Estás en sintonía de', footer: 'Vivencias, reflexiones y meditaciones a través de la palabra de Dios', whatsapp: '+58 424-384-9175' },
  { day: 5, time: '09:00', duration: 120, image: '/programs/regular/LasSagradasEscrituras.webp', name: 'Escudriñando Las Sagradas Escrituras', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!' },
  { day: 5, time: '11:00', duration: 60, image: '/programs/regular/Sumergidosensupresencia.webp', name: 'Sumergidos en Su Presencia', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!' },
  { day: 5, time: '15:00', duration: 60, image: '/programs/regular/ElClamordeMiPueblo.webp', name: 'El Clamor de Mi Pueblo', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!' },
  { day: 5, time: '16:00', duration: 120, image: '/programs/regular/EncuentroconJesucristo.webp', name: 'Encuentro con Jesucristo', header: 'Estás en sintonía de', footer: 'Una producción del Departamento de Evangelismo con su moderadora Neller de Piñuela' },
  {
    day: 5,
    time: '18:00',
    duration: 60,
    image: '/programs/regular/AlfayOmega.webp',
    name: 'Alfa y Omega',
    header: 'Estás en sintonía de',
    footer: 'Patrocinadores: Panadería La Nonna | Academia Twin Tongues | @longyu.shop',
    ads: [
      {
        id: 'ace-cambio',
        type: 'video',
        src: '/programs/ads/ACE_Cambio_30s.webm',
        alt: 'Publicidad ACE - Monitor Cambiario Gratis',
        title: 'ACE - Monitor Cambiario Gratis',
        url: 'https://acecambio.pro',
        linkLabel: 'acecambio.pro ↗',
        hasAudio: false,
        durationMs: 30000,
      },
      {
        id: 'contaexperto',
        type: 'video',
        src: '/programs/ads/ContaExperto_30s.webm',
        alt: 'Publicidad ContaExperto - Tu contabilidad, bajo control',
        title: 'ContaExperto - Tu contabilidad, bajo control',
        url: 'https://www.contaexperto.com',
        linkLabel: 'contaexperto.com ↗',
        hasAudio: false,
        durationMs: 30000,
      },
    ],
  },
  { day: 5, time: '19:00', duration: 120, image: '/programs/regular/Tiempoderefrigerio.webp', name: 'Tiempo de Refrigerio', header: 'Estás en sintonía de', footer: 'Patrocinadores: Pincho Pocholin | Kiosco La Bendición | Iglesia Tiempo de Refrigerio | Escríbenos al +58 424-315-7126' },

  // Saturday
  { day: 6, time: '05:00', duration: 120, image: '/programs/regular/AmanecerConCristo.webp', name: 'Amanecer con Cristo', header: 'Estás en sintonía de', footer: 'Patrocinadores: Inversiones y Variedad Yalex A&B | Inversiones Karvican | Cerrajería El Cóndor' },
  { day: 6, time: '15:00', duration: 60, image: '/programs/regular/ElClamordeMiPueblo.webp', name: 'El Clamor de Mi Pueblo', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!' },
  { day: 6, time: '16:00', duration: 120, image: '/programs/regular/EnOndaConCristo.webp', name: 'En Onda Con Cristo', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!' },
  { day: 6, time: '21:00', duration: 60, image: '/programs/regular/VivenciasenCristo.webp', name: 'Vivencias en Cristo', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!' },

  // Sunday
  { day: 0, time: '07:00', duration: 120, image: '/programs/regular/Micasayyo.webp', name: 'Mi Casa y Yo', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!' },
  { day: 0, time: '11:00', duration: 60, image: '/programs/regular/SermonPastoral.webp', name: 'Sermón Pastoral', header: 'Estás en sintonía de', footer: 'Enseñanza pastoral con el Pastor Nelgar Rondón.', conductor: 'Pastor Nelgar Rondón', programId: 'sermon-pastoral' },
  { day: 0, time: '15:00', duration: 60, image: '/programs/regular/ElClamordeMiPueblo.webp', name: 'El Clamor de Mi Pueblo', header: 'Estás en sintonía de', footer: '¡Comunícate con nosotros para patrocinarnos!' },
  { day: 0, time: '16:00', duration: 120, images: ['/programs/regular/seguidoresdecristo1.webp', '/programs/regular/seguidoresdecristo2.webp', '/programs/regular/seguidoresdecristo4.webp'], name: 'Seguidores de Cristo', header: 'Estás en sintonía de', footer: '¿Con qué limpiará el joven su camino? Con guardar tu palabra. - Salmos 119:9', programId: 'seguidores-de-cristo' },
];

const adSchedule = [
  { day: 1, time: '12:00', duration: 45 },
  { day: 3, time: '12:00', duration: 45 },
  { day: 4, time: '17:00', duration: 45 },
  { day: 5, time: '13:00', duration: 45 },
];

const randomAds = [
  { image: '/programs/regular/LasSagradasEscrituras.webp', name: 'Escudriñando Las Sagradas Escrituras', header: 'No te pierdas el programa', footer: '¡Comunícate con nosotros para patrocinarnos!' },
];

const OVERLAY_BASE_URL = import.meta.env.VITE_OVERLAY_BASE_URL;

function App() {
  const [devPreview] = useState(() => getDevPreviewConfig());
  const [currentImage, setCurrentImage] = useState(null);
  const [dailyVerse, setDailyVerse] = useState(() => getDailyVerse());
  const [activeSlideImage, setActiveSlideImage] = useState(null);
  const [darkToggle, setDarkToggle] = useState(() => {
    if (devPreview?.theme === 'dark') return true;
    if (devPreview?.theme === 'light') return false;
    return localStorage.getItem('darkMode') === 'true';
  });
  const [showDonationInfo, setShowDonationInfo] = useState(false);
  const [showBibleCard, setShowBibleCard] = useState(false);
  const [bibleInitialSelection, setBibleInitialSelection] = useState(null);
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [inspectedAd, setInspectedAd] = useState(null);
  const [showScheduleModal, setShowScheduleModal] = useState(
    () => devPreview?.mode === 'sermon_schedule'
  );
  const [recordingSnapshot, setRecordingSnapshot] = useState(null);
  const [recordingBusy, setRecordingBusy] = useState(false);
  const [sermonTranscript, setSermonTranscript] = useState(() => {
    if (!devPreview) return null;
    if (
      devPreview.mode === 'sermon_live' ||
      devPreview.mode === 'sermon_video' ||
      devPreview.mode === 'sermon_fullscreen'
    ) {
      return {
        configured: true,
        autoSchedule: true,
        active: LIVE_SERMON_PREVIEW,
        latest: SAVED_SERMON_PREVIEW,
        history: [SAVED_SERMON_PREVIEW],
      };
    }
    return {
      configured: true,
      autoSchedule: true,
      active: null,
      latest: SAVED_SERMON_PREVIEW,
      history: [
        SAVED_SERMON_PREVIEW,
        {
          ...SAVED_SERMON_PREVIEW,
          id: 'sermon_preview_prev',
          title: 'Sermón Pastoral · 13 dic 2026',
          startedAt: '2026-12-13T15:00:00.000Z',
        },
      ],
    };
  });
  const [selectedPastSermon, setSelectedPastSermon] = useState(null);
  const [sermonModalProgramId, setSermonModalProgramId] = useState('');
  const [sermonModalOpen, setSermonModalOpen] = useState(
    () => devPreview?.mode === 'sermon_summary'
  );
  const [sermonPanelOpen, setSermonPanelOpen] = useState(false);

  const loadDraftFromStorage = () => {
    try {
      const saved = localStorage.getItem('hermon-radio-overlay');
      if (saved) {
        const parsed = JSON.parse(saved);
        const type = parsed.type || 'vdoninja';
        const legacyUrl = typeof parsed.url === 'string' ? parsed.url : '';
        const imageUrl =
          typeof parsed.imageUrl === 'string'
            ? parsed.imageUrl
            : type === 'image'
              ? legacyUrl
              : '';
        const youtubeUrl =
          typeof parsed.youtubeUrl === 'string'
            ? parsed.youtubeUrl
            : type === 'youtube'
              ? legacyUrl
              : '';
        return {
          ...DEFAULT_OVERLAY,
          visible: true,
          type,
          url: legacyUrl,
          imageUrl,
          youtubeUrl,
          title: parsed.title || '',
          text: parsed.text || '',
          bgColor: parsed.bgColor || DEFAULT_OVERLAY.bgColor,
          textColor: parsed.textColor || DEFAULT_OVERLAY.textColor,
          position: parsed.position || DEFAULT_OVERLAY.position,
          fit: parsed.fit || DEFAULT_OVERLAY.fit,
        };
      }
    } catch (error) {
      console.warn('Error loading overlay draft from localStorage:', error);
    }
    return { ...DEFAULT_OVERLAY, visible: true, type: 'vdoninja', imageUrl: '', youtubeUrl: '' };
  };

  // Live broadcast state (server truth, always synced via SSE/polling even when signed in as admin)
  const [liveOverlay, setLiveOverlay] = useState(() => {
    if (devPreview?.mode === 'sermon_video') {
      return normalizeOverlayState({
        ...DEFAULT_OVERLAY,
        visible: true,
        type: 'image',
        url: '/programs/regular/SermonPastoral.webp',
        position: 'inline',
        fit: 'cover',
        title: 'Transmisión en vivo · Iglesia Hermón',
        text: '',
      });
    }
    if (devPreview?.mode === 'sermon_fullscreen') {
      return normalizeOverlayState({
        ...DEFAULT_OVERLAY,
        visible: true,
        type: 'image',
        url: '/programs/regular/SermonPastoral.webp',
        position: 'fullscreen',
        fit: 'contain',
        title: 'Sermón Pastoral en vivo',
        text: '',
      });
    }
    return normalizeOverlayState(DEFAULT_OVERLAY);
  });
  // Local admin editor draft (never overwritten by SSE updates from other devices)
  const [draftOverlay, setDraftOverlay] = useState(loadDraftFromStorage);
  const [overlayBusy, setOverlayBusy] = useState(false);
  const overlayBusyRef = useRef(false);
  const [adminLoggingIn, setAdminLoggingIn] = useState(false);
  const [dismissedRevision, setDismissedRevision] = useState(null);
  const lastLiveMetaRef = useRef({ revision: -1, updatedAt: '' });
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminAuthed, setAdminAuthed] = useState(false);
  const [adminUserInput, setAdminUserInput] = useState('');
  const [adminPassInput, setAdminPassInput] = useState('');
  const [adminCreds, setAdminCreds] = useState({ user: '', pass: '' });
  const [adminEnter, setAdminEnter] = useState(false);
  const [adminMinimized, setAdminMinimized] = useState(false);
  const [overlayAnim, setOverlayAnim] = useState(false);
  const [overlayImageModalOpen, setOverlayImageModalOpen] = useState(false);
  const cameraWindow = useRef(null);
  const [customVdoLink, setCustomVdoLink] = useState('');
  const cameraInterval = useRef(null);
  const [cameraTabOpen, setCameraTabOpen] = useState(false);
  const [externalMode, setExternalMode] = useState(false);
  const [controlsMinimized, setControlsMinimized] = useState(false);
  const [studioAudioStream, setStudioAudioStream] = useState(null);
  const handleStudioAudioStream = useCallback((stream) => setStudioAudioStream(stream || null), []);
  const [toast, setToast] = useState(null);
  const {
    schedule: programSchedule,
    document: programasDocument,
    applyDocument: applyProgramasDocument,
  } = useProgramSchedule(devPreview ? '' : OVERLAY_BASE_URL, imageSchedule);

  const showToast = (message, type = 'success') => {
    const next = { message, type };
    setToast(next);
    setTimeout(() => {
      setToast((prev) => (prev === next ? null : prev));
    }, 2400);
  };

  useEffect(() => {
    const currentCamInterval = cameraInterval.current;
    const currentCamWindow = cameraWindow.current;
    return () => {
      if (currentCamInterval) clearInterval(currentCamInterval);
      if (currentCamWindow) currentCamWindow.close();
    };
  }, []);

  useEffect(() => {
    if (devPreview) {
      if (devPreview.mode === 'sermon_live') {
        setCurrentImage(SERMON_PROGRAM_PREVIEW);
      } else if (devPreview.mode === 'sermon_saved') {
        setCurrentImage(null);
      }
      return undefined;
    }

    const getCurrentImage = () => {
      const now = moment();
      const currentDay = now.day();
      const currentTime = now.format('HH:mm');

      const dateRangeImage = programSchedule.find(
        (schedule) =>
          schedule.startDate &&
          schedule.endDate &&
          now.isBetween(moment(schedule.startDate), moment(schedule.endDate).endOf('day'), null, '[]')
      );

      if (dateRangeImage) return dateRangeImage;

      const scheduledAdTime = adSchedule.find((schedule) => {
        const nowTime = moment(currentTime, 'HH:mm');
        const scheduleTime = moment(schedule.time, 'HH:mm');
        const scheduleEndTime = moment(schedule.time, 'HH:mm').add(schedule.duration, 'minutes');
        return schedule.day === currentDay && nowTime.isSameOrAfter(scheduleTime) && nowTime.isBefore(scheduleEndTime);
      });

      if (scheduledAdTime) return randomAds[Math.floor(Math.random() * randomAds.length)];

      const scheduledImage = programSchedule.find((schedule) => {
        const nowTime = moment(currentTime, 'HH:mm');
        const scheduleTime = moment(schedule.time, 'HH:mm');
        const scheduleEndTime = moment(schedule.time, 'HH:mm').add(schedule.duration, 'minutes');
        return schedule.day === currentDay && nowTime.isSameOrAfter(scheduleTime) && nowTime.isBefore(scheduleEndTime);
      });

      return scheduledImage || null;
    };

    const updateImage = () => {
      setCurrentImage(getCurrentImage());
      setDailyVerse((prev) => {
        const next = getDailyVerse();
        return prev.ref === next.ref ? prev : next;
      });
    };
    updateImage();
    const interval = setInterval(updateImage, 60000);
    return () => clearInterval(interval);
  }, [programSchedule, devPreview]);

  useEffect(() => {
    AOS.init({
      once: true,
      easing: 'ease-out-cubic',
    });
  }, []);

  const toggleDarkMode = () => {
    const newDarkMode = !darkToggle;
    setDarkToggle(newDarkMode);
    localStorage.setItem('darkMode', newDarkMode.toString());
  };

  const applyIncomingLiveOverlay = useCallback((rawData, { force = false } = {}) => {
    const normalized = normalizeOverlayState(rawData);
    const nextRev = normalized.revision || 0;
    const nextUpdatedAt = normalized.updated_at || '';
    const prev = lastLiveMetaRef.current;

    if (!force && prev.revision >= 0) {
      const isOlderRevision = nextRev < prev.revision && (!nextUpdatedAt || nextUpdatedAt <= prev.updatedAt);
      const isDuplicate = nextRev === prev.revision && nextUpdatedAt === prev.updatedAt;
      if (isOlderRevision || isDuplicate) return;
    }

    lastLiveMetaRef.current = { revision: nextRev, updatedAt: nextUpdatedAt };
    setLiveOverlay(normalized);
    setDismissedRevision((curr) => (curr !== null && curr !== nextRev ? null : curr));
  }, []);

  useEffect(() => {
    if (!OVERLAY_BASE_URL || devPreview) return undefined;
    const stop = subscribeOverlay(OVERLAY_BASE_URL, (data) => {
      applyIncomingLiveOverlay(data);
    });
    return stop;
  }, [applyIncomingLiveOverlay, devPreview]);

  useEffect(() => {
    if (adminOpen) {
      setAdminEnter(false);
      const id = requestAnimationFrame(() => setAdminEnter(true));
      return () => cancelAnimationFrame(id);
    }
    setAdminEnter(false);
    return undefined;
  }, [adminOpen]);

  useEffect(() => {
    try {
      localStorage.setItem(
        'hermon-radio-overlay',
        JSON.stringify({
          type: draftOverlay.type,
          url: draftOverlay.url,
          imageUrl: draftOverlay.imageUrl || '',
          youtubeUrl: draftOverlay.youtubeUrl || '',
          title: draftOverlay.title,
          text: draftOverlay.text,
          bgColor: draftOverlay.bgColor,
          textColor: draftOverlay.textColor,
          position: draftOverlay.position,
          fit: draftOverlay.fit,
        })
      );
    } catch (error) {
      console.warn('Error saving overlay draft to localStorage:', error);
    }
  }, [
    draftOverlay.type,
    draftOverlay.url,
    draftOverlay.imageUrl,
    draftOverlay.youtubeUrl,
    draftOverlay.title,
    draftOverlay.text,
    draftOverlay.bgColor,
    draftOverlay.textColor,
    draftOverlay.position,
    draftOverlay.fit,
  ]);

  useEffect(() => {
    setOverlayAnim(false);
    const id = requestAnimationFrame(() => setOverlayAnim(true));
    return () => cancelAnimationFrame(id);
  }, [liveOverlay.visible, liveOverlay.url, liveOverlay.type, liveOverlay.position, liveOverlay.fit, liveOverlay.text]);

  const adminLogin = async (e, trapValue = '') => {
    e?.preventDefault?.();
    if (adminLoggingIn) return;
    const domTrap =
      typeof e?.currentTarget?.elements?.namedItem === 'function'
        ? e.currentTarget.elements.namedItem('hp_website')?.value || ''
        : '';
    if (String(trapValue || domTrap).trim() !== '') {
      setAdminAuthed(false);
      showToast('Credenciales inválidas', 'error');
      return;
    }
    if (!adminUserInput || !adminPassInput) {
      showToast('Ingrese usuario y contraseña', 'error');
      return;
    }
    if (!OVERLAY_BASE_URL) {
      showToast('Configure VITE_OVERLAY_BASE_URL', 'error');
      return;
    }
    const creds = { user: adminUserInput.trim(), pass: adminPassInput };
    setAdminLoggingIn(true);
    try {
      await authCheck(OVERLAY_BASE_URL, creds);
      setAdminCreds(creds);
      setAdminAuthed(true);
      // Immediately fetch latest live state from server without overwriting any active stream
      try {
        const latest = await getOverlay(OVERLAY_BASE_URL);
        applyIncomingLiveOverlay(latest, { force: true });
      } catch {
        // SSE/polling will keep liveOverlay synced
      }
    } catch (err) {
      setAdminAuthed(false);
      showToast(err.message === 'unauthorized' ? 'Credenciales inválidas' : 'No se pudo verificar la sesión. Comprueba la conexión.', 'error');
    } finally {
      setAdminLoggingIn(false);
    }
  };

  const clearAdminSession = () => {
    setAdminCreds({ user: '', pass: '' });
    setAdminPassInput('');
    setRecordingSnapshot(null);
  };

  // Subscribe to internal recordings state & library ONLY while authenticated as Admin
  useEffect(() => {
    if (!adminAuthed || !OVERLAY_BASE_URL || !adminCreds.user || !adminCreds.pass) {
      setRecordingSnapshot(null);
      return undefined;
    }
    return subscribeRecordings(OVERLAY_BASE_URL, adminCreds, setRecordingSnapshot);
  }, [adminAuthed, adminCreds]);

  const refreshRecordings = useCallback(async () => {
    if (!adminAuthed || !OVERLAY_BASE_URL || !adminCreds.user || !adminCreds.pass) return;
    try {
      const snap = await getRecordings(OVERLAY_BASE_URL, adminCreds);
      setRecordingSnapshot(snap);
    } catch {
      // Ignore silent refresh error
    }
  }, [adminAuthed, adminCreds]);

  const handleStartRecording = async (payload = {}) => {
    if (!adminAuthed || !OVERLAY_BASE_URL || recordingBusy) return;
    setRecordingBusy(true);
    try {
      const res = await apiStartRecording(OVERLAY_BASE_URL, adminCreds, payload);
      if (res?.snapshot) setRecordingSnapshot(res.snapshot);
      showToast(`Grabación iniciada: ${res?.active?.title || 'En curso'}`);
    } catch (err) {
      if (err.message === 'unauthorized') {
        setAdminAuthed(false);
        showToast('Vuelve a iniciar sesión para grabar', 'error');
      } else {
        showToast(err.message || 'No se pudo iniciar la grabación', 'error');
      }
    } finally {
      setRecordingBusy(false);
    }
  };

  const handleStopRecording = async () => {
    if (!adminAuthed || !OVERLAY_BASE_URL || recordingBusy) return;
    setRecordingBusy(true);
    try {
      const res = await apiStopRecording(OVERLAY_BASE_URL, adminCreds);
      if (res?.snapshot) setRecordingSnapshot(res.snapshot);
      showToast('Grabación guardada en la Biblioteca');
    } catch (err) {
      if (err.message === 'unauthorized') {
        setAdminAuthed(false);
        showToast('Vuelve a iniciar sesión', 'error');
      } else {
        showToast(err.message || 'Error al detener la grabación', 'error');
      }
    } finally {
      setRecordingBusy(false);
    }
  };

  const handleUpdateRecording = async (id, patch) => {
    if (!adminAuthed || !OVERLAY_BASE_URL) return false;
    try {
      const res = await apiUpdateRecording(OVERLAY_BASE_URL, adminCreds, id, patch);
      if (res?.snapshot) setRecordingSnapshot(res.snapshot);
      showToast('Detalles de grabación actualizados');
      return true;
    } catch (err) {
      showToast(err.message || 'No se pudo actualizar la grabación', 'error');
      return false;
    }
  };

  const handleDeleteRecording = async (id) => {
    if (!adminAuthed || !OVERLAY_BASE_URL) return;
    try {
      const res = await apiDeleteRecording(OVERLAY_BASE_URL, adminCreds, id);
      if (res?.snapshot) setRecordingSnapshot(res.snapshot);
      showToast('Grabación eliminada');
    } catch (err) {
      showToast(err.message || 'No se pudo eliminar la grabación', 'error');
    }
  };

  const handleDownloadRecording = async (rec) => {
    if (!adminAuthed || !OVERLAY_BASE_URL || !rec?.id) return;
    try {
      const { url, downloadName } = await apiRequestDownloadUrl(OVERLAY_BASE_URL, adminCreds, rec.id);
      const a = document.createElement('a');
      a.href = url;
      a.download = downloadName;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      showToast(err.message || 'No se pudo preparar la descarga', 'error');
    }
  };

  const dispatchOverlayAction = async (action, payload = {}, successMessage = 'Transmisión actualizada') => {
    if (!adminAuthed) {
      showToast('Inicia sesión para transmitir', 'error');
      return null;
    }
    if (!OVERLAY_BASE_URL) {
      showToast('Configure VITE_OVERLAY_BASE_URL', 'error');
      return null;
    }
    if (overlayBusyRef.current) return null;

    overlayBusyRef.current = true;
    setOverlayBusy(true);
    try {
      const saved = await postOverlayAction(OVERLAY_BASE_URL, adminCreds, action, payload);
      applyIncomingLiveOverlay(saved, { force: true });
      if (successMessage) showToast(successMessage);
      return saved;
    } catch (err) {
      if (err.message === 'unauthorized') {
        setAdminAuthed(false);
        showToast('Vuelve a iniciar sesión para transmitir', 'error');
      } else {
        showToast(err.message || 'Error al actualizar la transmisión', 'error');
      }
      return null;
    } finally {
      overlayBusyRef.current = false;
      setOverlayBusy(false);
    }
  };

  const saveProgramSchedule = async (document) => {
    if (!adminAuthed) {
      showToast('Inicia sesión para editar la programación', 'error');
      return false;
    }
    if (!OVERLAY_BASE_URL) {
      showToast('Configure VITE_OVERLAY_BASE_URL', 'error');
      return false;
    }
    try {
      const saved = await putProgramas(OVERLAY_BASE_URL, adminCreds, document);
      applyProgramasDocument(saved, 'network');
      showToast('Programación actualizada');
      return true;
    } catch (err) {
      if (err.message === 'unauthorized') {
        setAdminAuthed(false);
        showToast('Vuelve a iniciar sesión para editar', 'error');
      } else {
        showToast(err.message || 'Error al guardar la programación', 'error');
      }
      return false;
    }
  };

  const publishBiblePassage = async (draft) => {
    const isOverVideo = draft.displayMode === 'over_video' && hasActiveLiveVideo;
    const saved = await dispatchOverlayAction(
      'publish_text',
      {
        ...draft,
        visible: true,
        title: draft.title || 'bible',
        displayMode: isOverVideo ? 'over_video' : 'replace',
      },
      isOverVideo ? 'Versículo mostrado sobre el video' : 'Versículo publicado en pantalla'
    );
    return Boolean(saved);
  };

  const clearBibleOverlay = async () => {
    const isCaption = Boolean(hasActiveLiveVideo && liveOverlay.caption?.visible);
    const willRestore = Boolean(!isCaption && liveOverlay.type === 'text' && liveOverlay.previousSource);
    const saved = await dispatchOverlayAction(
      'clear_text',
      {},
      isCaption
        ? 'Versículo quitado del video'
        : willRestore
          ? `Volviendo a ${liveOverlay.previousSource?.label || 'el video anterior'}`
          : 'Texto quitado de pantalla'
    );
    return Boolean(saved);
  };

  const closeOverlayContent = async () => {
    if (!adminAuthed || !OVERLAY_BASE_URL) {
      setDismissedRevision(liveOverlay.revision ?? 0);
      return;
    }
    await dispatchOverlayAction('set_visibility', { visible: false }, 'Transmisión en pausa');
  };

  const youtubeEmbedUrl = (url) => buildYoutubeEmbedUrl(url);

  const vdoNinjaUrl = (url) => {
    if (!url) return '';
    let val = url.trim();

    if (val.startsWith('<iframe') && val.includes('src="')) {
      const srcMatch = val.match(/src="([^"]+)"/);
      if (srcMatch && srcMatch[1]) {
        val = srcMatch[1];
      }
    }

    if (!val.startsWith('http://') && !val.startsWith('https://')) {
      val = `https://${val}`;
    }

    try {
      const u = new URL(val);
      if (u.hostname.includes('vdo.ninja') || u.hostname.includes('obs.ninja')) {
        if (!u.searchParams.has('autoplay')) u.searchParams.set('autoplay', '1');
        return u.toString();
      }
      return val;
    } catch {
      return val;
    }
  };

  const shareApp = () => {
    const urlToShare = 'https://www.radiohermonfm.com';
    const message = encodeURIComponent('Escucha Radio Hermón - Un rocío que desciende de lo alto');
    window.open(`https://api.whatsapp.com/send?text=${message}%0A${urlToShare}`, '_blank');
    window.open(`https://t.me/share/url?url=${urlToShare}&text=${message}`, '_blank');
  };

  const toggleDonationInfo = () => setShowDonationInfo((prev) => !prev);
  const openBible = () => {
    setBibleInitialSelection(null);
    setShowBibleCard(true);
  };
  // Public real-time subscription to Live Sermon Pastoral Transcription (visible to all listeners)
  useEffect(() => {
    if (!OVERLAY_BASE_URL || devPreview) return undefined;
    let cancelled = false;
    fetchSermonTranscript(OVERLAY_BASE_URL)
      .then((snap) => {
        if (!cancelled) setSermonTranscript(snap);
      })
      .catch(() => {});

    const unsub = subscribeSermonTranscript(OVERLAY_BASE_URL, (snap) => {
      if (!cancelled) setSermonTranscript(snap);
    });
    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [devPreview]);

  const handleSelectPastSermon = async (id) => {
    if (!id) return;
    if (devPreview) return;
    if (sermonTranscript?.active?.id === id) {
      setSelectedPastSermon(null);
      return;
    }
    if (sermonTranscript?.latest?.id === id) {
      setSelectedPastSermon(sermonTranscript.latest);
      return;
    }
    if (!OVERLAY_BASE_URL) return;
    try {
      const data = await fetchSermonTranscriptById(OVERLAY_BASE_URL, id);
      setSelectedPastSermon(data);
    } catch {
      showToast('No se pudo cargar esa transcripción', 'error');
    }
  };

  const handleOpenTranscriptFromSchedule = async (id, programId = '') => {
    setSermonModalProgramId(programId || '');
    if (id) {
      await handleSelectPastSermon(id);
    }
    setSermonModalOpen(true);
  };

  const openBibleAtSelection = (selection) => {
    setBibleInitialSelection(selection || null);
    setShowBibleCard(true);
  };

  const openDailyVerseInBible = () => {
    setBibleInitialSelection(
      dailyVerse?.book
        ? { book: dailyVerse.book, chapter: dailyVerse.chapter, verse: dailyVerse.verse }
        : null
    );
    setShowBibleCard(true);
  };

  const copyToClipboard = async (text) => {
    const label = text.includes('\n') || text.length > 48 ? 'Datos copiados al portapapeles' : `Copiado: ${text}`;
    const ok = await copyTextSafe(text);
    showToast(ok ? label : 'No se pudo copiar automáticamente', ok ? 'success' : 'error');
  };

  const isListenerDismissed = !adminAuthed && dismissedRevision !== null && dismissedRevision === (liveOverlay.revision ?? 0);
  const overlayVisibleNow = Boolean(liveOverlay?.visible && !isListenerDismissed);
  const hasActiveLiveVideo = Boolean(
    liveOverlay?.visible && isVideoOverlayType(liveOverlay?.type) && liveOverlay?.url?.trim()
  );
  const activeVideoCaption =
    hasActiveLiveVideo && liveOverlay?.caption?.visible && liveOverlay?.caption?.text?.trim()
      ? liveOverlay.caption
      : null;
  const isStandaloneTextLive = Boolean(
    liveOverlay?.visible && liveOverlay?.type === 'text' && liveOverlay?.text?.trim()
  );

  const hasRenderableOverlayContent =
    (liveOverlay?.type === 'text' && Boolean(liveOverlay?.text?.trim())) ||
    ((liveOverlay?.type === 'image' || liveOverlay?.type === 'youtube' || liveOverlay?.type === 'vdoninja') &&
      Boolean(liveOverlay?.url?.trim()));

  const hasInlineOverlay =
    overlayVisibleNow && liveOverlay?.position === 'inline' && hasRenderableOverlayContent;

  useEffect(() => {
    if (!overlayVisibleNow || liveOverlay?.type !== 'image' || !liveOverlay?.url?.trim()) {
      setOverlayImageModalOpen(false);
    }
  }, [overlayVisibleNow, liveOverlay?.type, liveOverlay?.url]);

  const activePosterSrc =
    hasInlineOverlay && liveOverlay.type === 'image' && liveOverlay.url
      ? liveOverlay.url
      : currentImage?.images?.length
        ? activeSlideImage && currentImage.images.includes(activeSlideImage)
          ? activeSlideImage
          : currentImage.images[0]
        : currentImage?.image || null;

  useEffect(() => {
    let cancelled = false;
    if (!activePosterSrc) {
      applyPosterTheme(DEFAULT_POSTER_THEME);
      return undefined;
    }
    extractPosterTheme(activePosterSrc).then((theme) => {
      if (!cancelled) {
        applyPosterTheme(theme);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activePosterSrc]);

  const currentSlotText = currentImage ? formatSlotRange(currentImage.time, currentImage.duration) : null;
  const currentContactConfig = getProgramContactConfig(currentImage);
  const isFullscreenOverlay = overlayVisibleNow && liveOverlay?.position === 'fullscreen';
  const activeProgramAds = isFullscreenOverlay ? [] : normalizeProgramAds(currentImage);
  const hasSideAds = activeProgramAds.length > 0;
  const autoTranscriptProgramIds = Array.isArray(sermonTranscript?.autoProgramIds)
    ? sermonTranscript.autoProgramIds
    : ['sermon-pastoral', 'seguidores-de-cristo'];
  const liveSermon = sermonTranscript?.active || null;
  const latestSermon = sermonTranscript?.latest || null;
  const displayedSermon = selectedPastSermon || liveSermon || latestSermon || null;
  const modalHistory = useMemo(() => {
    const rawHistory = Array.isArray(sermonTranscript?.history) ? sermonTranscript.history : [];
    const combined = liveSermon
      ? [
          {
            id: liveSermon.id,
            programId: liveSermon.programId,
            programName: liveSermon.programName,
            startedAt: liveSermon.startedAt,
            status: liveSermon.status,
          },
          ...rawHistory.filter((h) => h.id !== liveSermon.id),
        ]
      : rawHistory;
    if (!sermonModalProgramId) return combined;
    const filtered = combined.filter((item) => item.programId === sermonModalProgramId);
    return filtered.length > 0 ? filtered : combined;
  }, [sermonTranscript?.history, liveSermon, sermonModalProgramId]);
  const showSideTranscript = Boolean(
    !isFullscreenOverlay &&
      (liveSermon || (sermonPanelOpen && displayedSermon))
  );
  const hasSideColumn = hasSideAds || showSideTranscript;
  const programCoverHeightClass = hasSideColumn ? 'h-56 sm:h-64' : 'h-44 sm:h-48';

  useEffect(() => {
    setInspectedAd(null);
  }, [currentImage]);

  return (
    <div className={darkToggle ? 'dark' : ''}>
      <InstallBanner />

      <div
        className="min-h-screen min-h-[100dvh] w-full max-w-full flex flex-col justify-center items-center pb-20 relative overflow-x-clip"
        style={{
          paddingTop: 'var(--nav-offset)',
          paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 5rem)',
          paddingLeft: 'max(0.75rem, env(safe-area-inset-left, 0px))',
          paddingRight: 'max(0.75rem, env(safe-area-inset-right, 0px))',
        }}
      >
        {/* Golden Silk Moving Texture Backdrop */}
        <AnimatedBackground darkMode={darkToggle} />

        {/* PWA Version Update Banner (Service Worker prompt cycle) */}
        <UpdateBanner />

        {/* Non-blocking Toast Feedback Pill */}
        {toast && (
          <div
            role={toast.type === 'error' ? 'alert' : 'status'}
            className="fixed left-1/2 -translate-x-1/2 z-[1100] max-w-[calc(100%-1.5rem)] glass-shell px-4 py-2 rounded-full flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800 dark:text-white shadow-xl"
            style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 5rem)' }}
          >
            <span className={toast.type === 'error' ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}>
              {toast.type === 'error' ? <CloseIcon className="w-4 h-4" /> : <CheckIcon className="w-4 h-4" />}
            </span>
            <span>{toast.message}</span>
          </div>
        )}

        {/* Main Stack Container (expands cleanly on desktop when program ads or live sermon transcript are active) */}
        <main
          className={`relative z-10 w-full mx-auto transition-all duration-300 ${
            hasSideColumn
              ? 'max-w-[440px] lg:max-w-[850px] flex flex-col lg:flex-row lg:items-start lg:justify-center gap-4 lg:gap-5'
              : 'max-w-[440px]'
          }`}
        >
          <div className="w-full max-w-[440px] mx-auto lg:mx-0 flex-shrink-0">
          {/* Uniform 4-Button Header Bar */}
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2 mb-2.5">
            <button
              type="button"
              onClick={shareApp}
              title="Compartir"
              data-aos="fade-down"
              data-aos-duration="500"
              data-aos-once="true"
              className="glass-pill py-2.5 px-1 sm:px-2 rounded-2xl flex items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-100 hover:scale-[1.03] transition-transform focus:outline-none focus:ring-2 focus:ring-amber-400"
            >
              <span className="accent-icon flex-shrink-0">
                <ShareIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </span>
              <span>Compartir</span>
            </button>

            <button
              type="button"
              onClick={toggleDonationInfo}
              title="Donar"
              data-aos="fade-down"
              data-aos-duration="650"
              data-aos-once="true"
              className="glass-pill py-2.5 px-1 sm:px-2 rounded-2xl flex items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-100 hover:scale-[1.03] transition-transform focus:outline-none focus:ring-2 focus:ring-amber-400"
            >
              <span className="accent-icon flex-shrink-0">
                <HeartIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </span>
              <span>Donar</span>
            </button>

            <button
              type="button"
              onClick={toggleDarkMode}
              title={darkToggle ? 'Modo claro' : 'Modo oscuro'}
              data-aos="fade-down"
              data-aos-duration="800"
              data-aos-once="true"
              className="glass-pill py-2.5 px-1 sm:px-2 rounded-2xl flex items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-100 hover:scale-[1.03] transition-transform focus:outline-none focus:ring-2 focus:ring-amber-400"
            >
              <span className="accent-icon flex-shrink-0">
                {darkToggle ? (
                  <SunIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                ) : (
                  <MoonIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                )}
              </span>
              <span>{darkToggle ? 'Claro' : 'Oscuro'}</span>
            </button>

            <button
              type="button"
              onClick={openBible}
              title="Biblia"
              data-aos="fade-down"
              data-aos-duration="950"
              data-aos-once="true"
              className={`glass-pill py-2.5 px-1 sm:px-2 rounded-2xl flex items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-100 hover:scale-[1.03] transition-transform focus:outline-none focus:ring-2 focus:ring-amber-400 ${
                showBibleCard ? 'accent-ring' : ''
              }`}
            >
              <span className="accent-icon flex-shrink-0">
                <BookIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </span>
              <span>Biblia</span>
            </button>
          </div>

          {/* Primary Opal Neo-Glass Card */}
          <div
            className="glass-shell rounded-[28px] p-4 sm:p-5 space-y-4 text-slate-800 dark:text-slate-100"
            {...(liveOverlay.type !== 'hls' && { 'data-aos': 'zoom-in', 'data-aos-delay': '150' })}
          >
            {/* Brand Header with Circular 95.3 FM Logo */}
            <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-slate-200/70 dark:border-white/10">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="/android-chrome-512x512.png"
                  alt="Logo Radio Hermón 95.3 FM"
                  className="w-12 h-12 rounded-full object-cover shadow-md border-2 border-white dark:border-amber-400/40 flex-shrink-0"
                />
                <div className="min-w-0 text-left">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h1 className="text-[17px] sm:text-xl font-extrabold text-slate-800 dark:text-white tracking-tight leading-tight">
                      Radio Hermón
                    </h1>
                    <span className="pill-gold-soft text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap">
                      95.3 FM
                    </span>
                  </div>
                  <p className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                    Un rocío que desciende de lo alto
                  </p>
                </div>
              </div>

              <div className="badge-emerald-live px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-bold flex items-center gap-1.5 flex-shrink-0">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                EN VIVO
              </div>
            </div>

            {/* Center Dynamic Display: Inline Overlay -> Current Program -> Default Cover */}
            {hasInlineOverlay ? (
              <div className="glass-inner rounded-2xl p-3 space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <span className="pill-gold-soft text-xs font-bold px-2.5 py-0.5 rounded-full">
                    Transmisión Especial
                  </span>
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {liveOverlay.type === 'vdoninja'
                      ? liveOverlay.studioAudioOnly && liveOverlay.audioSource === 'studio'
                        ? 'Audio en vivo · Estudio'
                        : 'Video directo'
                      : liveOverlay.type === 'youtube'
                      ? 'Video'
                      : liveOverlay.type === 'image'
                      ? 'Imagen'
                      : isBibleOverlayText(liveOverlay.text, liveOverlay.title)
                      ? 'Santa Biblia'
                      : 'Comunicado'}
                  </span>
                </div>

                <div
                  className={`transition-all duration-300 ${
                    overlayAnim ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-1 scale-95'
                  }`}
                >
                  {liveOverlay.type === 'image' && (
                    <div className="relative w-full rounded-xl overflow-hidden">
                      <img
                        key={liveOverlay.url}
                        src={liveOverlay.url}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                        onClick={() => setOverlayImageModalOpen(true)}
                        title="Haz clic para ampliar"
                        className={`w-full max-h-64 rounded-xl cursor-pointer hover:scale-[1.01] transition-transform ${
                          liveOverlay.fit === 'cover' ? 'object-cover' : 'object-contain'
                        }`}
                      />
                      {liveOverlay.text && (
                        <div className="flex absolute inset-0 justify-center items-center p-4 pointer-events-none">
                          <div
                            className="inline-block rounded-xl px-4 py-2.5 shadow-lg pointer-events-auto max-w-full text-center"
                            style={{ backgroundColor: liveOverlay.bgColor }}
                          >
                            <div
                              className="text-base sm:text-lg font-bold whitespace-pre-wrap break-words"
                              style={{ color: liveOverlay.textColor }}
                            >
                              {liveOverlay.text}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {liveOverlay.type === 'youtube' && (
                    <div className="relative overflow-hidden w-full bg-black rounded-xl shadow-md aspect-video">
                      <iframe
                        key={liveOverlay.url}
                        src={youtubeEmbedUrl(liveOverlay.url)}
                        allow="autoplay; encrypted-media; picture-in-picture"
                        allowFullScreen
                        className="w-full h-full border-none"
                        title="Superposición de YouTube"
                      />
                      {activeVideoCaption && (
                        <div className="absolute inset-x-2 bottom-2 z-20 pointer-events-none">
                          <div className="pointer-events-auto">
                            <ScriptureOverlayCard
                              text={activeVideoCaption.text}
                              title={activeVideoCaption.title}
                              bgColor={activeVideoCaption.bgColor}
                              textColor={activeVideoCaption.textColor}
                              variant="video-overlay"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {liveOverlay.type === 'vdoninja' && (
                    liveOverlay.studioAudioOnly && activeVideoCaption ? (
                      <div className="space-y-2">
                        <WhepLivePlayer
                          url={liveOverlay.url}
                          audioSource={liveOverlay.audioSource || 'radio'}
                          studioAudioOnly
                          headlessAudioOnly
                          onStudioAudioStream={handleStudioAudioStream}
                        />
                        <ScriptureOverlayCard
                          text={activeVideoCaption.text}
                          title={activeVideoCaption.title}
                          bgColor={activeVideoCaption.bgColor}
                          textColor={activeVideoCaption.textColor}
                          variant="inline"
                        />
                      </div>
                    ) : (
                      <div className="relative overflow-hidden w-full bg-black rounded-xl shadow-md aspect-video">
                        <WhepLivePlayer
                          url={liveOverlay.url}
                          fallbackIframeUrl={vdoNinjaUrl(liveOverlay.url)}
                          audioSource={liveOverlay.audioSource || 'radio'}
                          studioAudioOnly={Boolean(liveOverlay.studioAudioOnly)}
                          onStudioAudioStream={handleStudioAudioStream}
                          className="w-full h-full object-contain"
                        />
                        {activeVideoCaption && (
                          <div className="absolute inset-x-2 bottom-2 z-20 pointer-events-none">
                            <div className="pointer-events-auto">
                              <ScriptureOverlayCard
                                text={activeVideoCaption.text}
                                title={activeVideoCaption.title}
                                bgColor={activeVideoCaption.bgColor}
                                textColor={activeVideoCaption.textColor}
                                variant="video-overlay"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  )}

                  {liveOverlay.type === 'text' && (
                    <ScriptureOverlayCard
                      text={liveOverlay.text}
                      title={liveOverlay.title}
                      bgColor={liveOverlay.bgColor}
                      textColor={liveOverlay.textColor}
                      variant="inline"
                    />
                  )}
                </div>
              </div>
            ) : currentImage ? (
              <div className="glass-inner rounded-2xl p-4 space-y-3 text-center">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                    {currentImage.header}
                  </span>
                  {currentSlotText && (
                    <span className="pill-gold-soft text-[11px] font-bold px-2.5 py-0.5 rounded-full whitespace-nowrap flex-shrink-0">
                      {currentSlotText}
                    </span>
                  )}
                </div>

                {currentImage.images ? (
                  <button
                    type="button"
                    onClick={() => setImageModalOpen(true)}
                    title="Haz clic para ampliar"
                    className="relative mx-auto block w-fit max-w-full rounded-2xl overflow-hidden shadow-md border-2 border-white dark:border-white/15 bg-white/50 dark:bg-slate-900/50 cursor-pointer group focus:outline-none focus:ring-2 focus:ring-amber-400"
                  >
                    <Slideshow
                      images={currentImage.images}
                      interval={4000}
                      imgClassName={`${programCoverHeightClass} w-auto max-w-full object-contain`}
                      title="Haz clic para ampliar"
                      onSlideChange={setActiveSlideImage}
                    />
                    <span className="absolute top-2 right-2 z-20 w-7 h-7 rounded-full bg-black/50 backdrop-blur-md text-white flex items-center justify-center border border-white/25 group-hover:scale-110 transition-transform">
                      <ZoomIcon />
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setImageModalOpen(true)}
                    title="Haz clic para ampliar"
                    className="relative mx-auto block w-fit max-w-full rounded-2xl overflow-hidden shadow-md border-2 border-white dark:border-white/15 bg-white/50 dark:bg-slate-900/50 cursor-pointer group focus:outline-none focus:ring-2 focus:ring-amber-400"
                  >
                    <img
                      src={currentImage.image}
                      alt={currentImage.name}
                      className={`${programCoverHeightClass} w-auto mx-auto object-contain transition-transform duration-300 group-hover:scale-[1.02]`}
                    />
                    <span className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/50 backdrop-blur-md text-white flex items-center justify-center border border-white/25">
                      <ZoomIcon />
                    </span>
                  </button>
                )}

                <div className="space-y-1">
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-800 dark:text-white leading-snug">
                    {currentImage.name}
                  </h2>
                  {!hasSideAds && currentImage.footer && !currentContactConfig?.hideRedundantFooter && (
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed px-1">
                      <LinkedProgramText text={currentImage.footer} />
                    </p>
                  )}
                  <ProgramContactActions program={currentImage} />
                </div>
              </div>
            ) : (
              <div className="glass-inner rounded-2xl px-4 py-5 sm:px-6 sm:py-6 space-y-4 text-center">
                <div className="flex items-center justify-between gap-2">
                  <span className="badge-emerald-live px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider inline-flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Espacio disponible
                  </span>
                  <span className="pill-gold-soft text-[11px] font-bold px-2.5 py-0.5 rounded-full">
                    Versículo del día
                  </span>
                </div>

                <button
                  type="button"
                  onClick={openDailyVerseInBible}
                  className="group block w-full space-y-3 py-1.5 px-2 rounded-xl text-center hover:bg-white/35 dark:hover:bg-white/[0.06] transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-400"
                  title="Abrir versículo en Santa Biblia"
                  aria-label={`Abrir ${dailyVerse.ref} en Santa Biblia`}
                >
                  <span className="block font-scripture italic text-lg sm:text-[22px] leading-[1.6] font-medium text-slate-800 dark:text-slate-100">
                    “{dailyVerse.text}”
                  </span>
                  <span className="inline-flex items-center gap-2 pill-gold-soft px-4 py-1.5 rounded-full text-sm sm:text-base font-extrabold tracking-wide shadow-sm group-hover:scale-[1.02] transition-transform">
                    <BookIcon className="w-4 h-4 flex-shrink-0" />
                    <span>{dailyVerse.ref} · RVR1960</span>
                  </span>
                </button>
              </div>
            )}

            {/* Keep Studio WebRTC audio connected invisibly when a full-card Bible verse temporarily replaces the screen */}
            {liveOverlay.visible &&
              liveOverlay.type === 'text' &&
              liveOverlay.audioSource === 'studio' &&
              liveOverlay.previousSource?.type === 'vdoninja' &&
              liveOverlay.previousSource?.url && (
                <WhepLivePlayer
                  url={liveOverlay.previousSource.url}
                  audioSource="studio"
                  studioAudioOnly={Boolean(liveOverlay.studioAudioOnly)}
                  headlessAudioOnly
                  onStudioAudioStream={handleStudioAudioStream}
                />
              )}

            {/* Audio Player with Live Spectrogram & Real-Time Studio Audio Replacement */}
            <CustomPlayer
              darkMode={darkToggle}
              src="https://app0102.sonicpanelradio.com/8840/stream"
              studioAudioActive={Boolean(
                liveOverlay.visible &&
                  liveOverlay.audioSource === 'studio' &&
                  (liveOverlay.type === 'vdoninja' ||
                    (liveOverlay.type === 'text' &&
                      liveOverlay.previousSource?.type === 'vdoninja' &&
                      liveOverlay.previousSource?.url))
              )}
              studioAudioStream={studioAudioStream}
            />

            {/* Mobile-only Live Transcript Jump Cue (only visible while transcribing live) */}
            {showSideTranscript && liveSermon && (
              <button
                type="button"
                onClick={() => {
                  document
                    .getElementById('live-transcript-panel')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="lg:hidden w-full badge-emerald-live px-3.5 py-2 rounded-2xl text-xs font-extrabold flex items-center justify-between gap-2 transition-transform active:scale-[0.99]"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse flex-shrink-0" />
                  <span className="truncate">Transcripción en vivo disponible</span>
                </span>
                <span className="whitespace-nowrap flex-shrink-0">Ver ↓</span>
              </button>
            )}

            {/* Bottom Action Row: Schedule Button + Social Icons */}
            <div className="flex items-center justify-between pt-0.5">
              <button
                type="button"
                onClick={() => setShowScheduleModal(true)}
                title="Ver Programas"
                className="glass-pill px-4 py-2.5 rounded-2xl text-sm font-bold text-slate-700 dark:text-slate-100 flex items-center gap-2 hover:scale-[1.03] transition-transform focus:outline-none focus:ring-2 focus:ring-amber-400"
              >
                <span className="accent-icon">
                  <CalendarIcon />
                </span>
                <span>Ver Programas</span>
              </button>

              <div className="flex items-center gap-2">
                <a
                  href="https://www.facebook.com/Hermon95.3"
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Facebook Radio Hermón"
                  title="Facebook Radio Hermón"
                  className="glass-pill w-10 h-10 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover-accent-icon hover:scale-105 transition-all"
                >
                  <FacebookIcon />
                </a>
                <a
                  href="https://www.instagram.com/radiohermon/"
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Instagram Radio Hermón"
                  title="Instagram Radio Hermón"
                  className="glass-pill w-10 h-10 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover-accent-icon hover:scale-105 transition-all"
                >
                  <InstagramIcon />
                </a>
              </div>
            </div>
          </div>
          </div>

          {hasSideColumn && (
            <aside
              id={showSideTranscript ? 'live-transcript-panel' : undefined}
              aria-label={showSideTranscript ? 'Transcripción del Sermón Pastoral' : 'Publicidad del programa'}
              data-aos="fade-up"
              data-aos-duration="350"
              className="w-full max-w-[440px] lg:w-[370px] xl:w-[390px] mx-auto lg:mx-0 lg:mt-[50px] flex-shrink-0 space-y-4"
            >
              {showSideTranscript && (liveSermon || displayedSermon) && (
                <SermonTranscriptPanel
                  sermon={liveSermon || displayedSermon}
                  history={sermonTranscript?.history || []}
                  variant="panel"
                  darkMode={darkToggle}
                  canClose={!liveSermon}
                  onClose={() => setSermonPanelOpen(false)}
                  onExpand={() => {
                    const target = liveSermon || displayedSermon;
                    setSermonModalProgramId(target?.programId || '');
                    setSelectedPastSermon(liveSermon ? null : target);
                    setSermonModalOpen(true);
                  }}
                  onOpenBibleSelection={openBibleAtSelection}
                  onCopyText={copyToClipboard}
                  onSelectHistoryId={handleSelectPastSermon}
                />
              )}
              {hasSideAds && (
                <ProgramAdsPanel
                  ads={activeProgramAds}
                  programName={currentImage?.name || ''}
                  onInspectAd={setInspectedAd}
                />
              )}
            </aside>
          )}
        </main>

        {/* Modals & Institutional Footer */}
        <DonationInfo
          showDonationInfo={showDonationInfo}
          toggleDonationInfo={toggleDonationInfo}
          copyToClipboard={copyToClipboard}
          darkMode={darkToggle}
        />

        <Footer />

        <BibleModal
          isOpen={showBibleCard}
          onClose={() => {
            setShowBibleCard(false);
            setBibleInitialSelection(null);
          }}
          darkMode={darkToggle}
          initialSelection={bibleInitialSelection}
          broadcast={adminAuthed ? {
            bgColor: activeVideoCaption ? activeVideoCaption.bgColor : liveOverlay.bgColor,
            textColor: activeVideoCaption ? activeVideoCaption.textColor : liveOverlay.textColor,
            position: liveOverlay.position,
            hasActiveVideo: hasActiveLiveVideo,
            activeVideoLabel: hasActiveLiveVideo ? getOverlayDisplayLabel(liveOverlay) : '',
            isCaptionOverVideo: Boolean(activeVideoCaption),
            hasRecoverableVideo: Boolean(isStandaloneTextLive && liveOverlay.previousSource),
            recoverableLabel: liveOverlay.previousSource?.label || '',
            isLive: Boolean(activeVideoCaption || isStandaloneTextLive),
            isBibleStyle: activeVideoCaption
              ? isBibleOverlayText(activeVideoCaption.text, activeVideoCaption.title)
              : isBibleOverlayText(liveOverlay.text, liveOverlay.title),
            liveText: activeVideoCaption
              ? activeVideoCaption.text.trim()
              : isStandaloneTextLive
                ? liveOverlay.text.trim()
                : '',
            liveTitle: activeVideoCaption ? activeVideoCaption.title || '' : liveOverlay.title || '',
            liveBgColor: activeVideoCaption ? activeVideoCaption.bgColor : liveOverlay.bgColor,
            liveTextColor: activeVideoCaption ? activeVideoCaption.textColor : liveOverlay.textColor,
            livePosition: liveOverlay.position,
            onPublish: publishBiblePassage,
            onClear: clearBibleOverlay,
          } : null}
        />

        {/* Repositionable Admin Broadcast Dock (Top / Bottom / Left / Right) */}
        <AdminBroadcastDock
          adminOpen={adminOpen}
          adminEnter={adminEnter}
          setAdminOpen={setAdminOpen}
          adminAuthed={adminAuthed}
          setAdminAuthed={setAdminAuthed}
          adminLoggingIn={adminLoggingIn}
          adminLogin={adminLogin}
          onClearSession={clearAdminSession}
          onNotify={showToast}
          adminUserInput={adminUserInput}
          setAdminUserInput={setAdminUserInput}
          adminPassInput={adminPassInput}
          setAdminPassInput={setAdminPassInput}
          adminMinimized={adminMinimized}
          setAdminMinimized={setAdminMinimized}
          liveOverlay={liveOverlay}
          draftOverlay={draftOverlay}
          setDraftOverlay={setDraftOverlay}
          dispatchOverlayAction={dispatchOverlayAction}
          overlayBusy={overlayBusy}
          cameraTabOpen={cameraTabOpen}
          setCameraTabOpen={setCameraTabOpen}
          externalMode={externalMode}
          setExternalMode={setExternalMode}
          controlsMinimized={controlsMinimized}
          setControlsMinimized={setControlsMinimized}
          customVdoLink={customVdoLink}
          setCustomVdoLink={setCustomVdoLink}
          cameraWindow={cameraWindow}
          pkgVersion={pkg.version}
          onOpenBible={openBible}
          recordingSnapshot={recordingSnapshot}
          recordingBusy={recordingBusy}
          programs={programasDocument?.programs || []}
          currentProgramName={currentImage?.name || ''}
          onStartRecording={handleStartRecording}
          onStopRecording={handleStopRecording}
          onUpdateRecording={handleUpdateRecording}
          onDeleteRecording={handleDeleteRecording}
          onDownloadRecording={handleDownloadRecording}
          onRefreshRecordings={refreshRecordings}
        />

        {/* Discreet Floating Admin Lock Trigger (top-right, completely hidden until hover) */}
        {!adminOpen && (
          <button
            type="button"
            onClick={() => setAdminOpen(true)}
            title="Admin"
            aria-label="Abrir panel de administración"
            style={{
              top: 'calc(env(safe-area-inset-top, 0px) + 0.65rem)',
              right: 'calc(env(safe-area-inset-right, 0px) + 0.75rem)',
            }}
            className="fixed z-[221] opacity-0 hover:opacity-100 focus-visible:opacity-100 transition-opacity duration-200 w-9 h-9 sm:w-11 sm:h-11 flex items-center justify-center glass-pill text-slate-600 dark:text-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-amber-400"
          >
            <LockIcon />
          </button>
        )}

        {/* Fullscreen Overlay */}
        {overlayVisibleNow &&
          liveOverlay?.position === 'fullscreen' &&
          hasRenderableOverlayContent && (
            <div
              className={`fixed inset-0 z-[150] flex items-center justify-center p-2 md:p-6 transition-opacity duration-200 backdrop-blur-sm ${
                overlayAnim ? 'bg-slate-900/75 opacity-100' : 'bg-slate-900/0 opacity-0'
              }`}
              onClick={(e) => {
                if (e.target === e.currentTarget) closeOverlayContent();
              }}
            >
              <div
                className={`relative w-full h-full max-w-screen max-h-screen rounded-3xl overflow-hidden bg-slate-950 border border-white/15 transform transition-all duration-200 ${
                  overlayAnim ? 'opacity-100 scale-100' : 'opacity-0 scale-95'
                }`}
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={closeOverlayContent}
                  className="absolute top-4 right-4 z-[160] w-10 h-10 rounded-full glass-pill-dark text-white flex items-center justify-center hover:scale-105 transition-transform focus:outline-none"
                  aria-label={adminAuthed ? 'Pausar transmisión para oyentes' : 'Cerrar vista'}
                  title={adminAuthed ? 'Pausar transmisión para oyentes' : 'Cerrar vista'}
                >
                  <CloseIcon />
                </button>

                {liveOverlay.type === 'image' && (
                  <div className="relative w-full h-full">
                    <img
                      key={liveOverlay.url}
                      src={liveOverlay.url}
                      alt=""
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      onClick={() => setOverlayImageModalOpen(true)}
                      title="Haz clic para ampliar"
                      className={`w-full h-full cursor-zoom-in ${
                        liveOverlay.fit === 'cover' ? 'object-cover' : 'object-contain'
                      }`}
                    />
                    {liveOverlay.text && (
                      <div className="flex absolute inset-0 justify-center items-center p-6 pointer-events-none">
                        <div className="max-w-4xl text-center text-white pointer-events-auto">
                          <div
                            className="inline-block rounded-2xl px-6 py-4 shadow-2xl"
                            style={{ backgroundColor: liveOverlay.bgColor }}
                          >
                            <div
                              className="text-2xl font-bold whitespace-pre-wrap sm:text-4xl lg:text-6xl"
                              style={{ color: liveOverlay.textColor }}
                            >
                              {liveOverlay.text}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {liveOverlay.type === 'youtube' && (
                  <div className="relative w-full h-full bg-black">
                    <iframe
                      key={liveOverlay.url}
                      src={youtubeEmbedUrl(liveOverlay.url)}
                      allow="autoplay; encrypted-media; picture-in-picture"
                      allowFullScreen
                      className="w-full h-full border-none"
                      title="Superposición de YouTube en pantalla completa"
                    />
                    {activeVideoCaption && (
                      <div className="absolute inset-x-4 sm:inset-x-10 bottom-6 sm:bottom-10 z-[155] flex justify-center pointer-events-none">
                        <div className="w-full max-w-3xl pointer-events-auto">
                          <ScriptureOverlayCard
                            text={activeVideoCaption.text}
                            title={activeVideoCaption.title}
                            bgColor={activeVideoCaption.bgColor}
                            textColor={activeVideoCaption.textColor}
                            variant="video-overlay-fullscreen"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {liveOverlay.type === 'vdoninja' && (
                  liveOverlay.studioAudioOnly && activeVideoCaption ? (
                    <div className="flex w-full h-full overflow-y-auto px-4 sm:px-6 py-16">
                      <WhepLivePlayer
                        url={liveOverlay.url}
                        audioSource={liveOverlay.audioSource || 'radio'}
                        studioAudioOnly
                        headlessAudioOnly
                        onStudioAudioStream={handleStudioAudioStream}
                      />
                      <div className="m-auto min-w-0 w-full max-w-3xl text-center">
                        <ScriptureOverlayCard
                          text={activeVideoCaption.text}
                          title={activeVideoCaption.title}
                          bgColor={activeVideoCaption.bgColor}
                          textColor={activeVideoCaption.textColor}
                          variant="fullscreen"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="relative w-full h-full bg-black">
                      <WhepLivePlayer
                        url={liveOverlay.url}
                        fallbackIframeUrl={vdoNinjaUrl(liveOverlay.url)}
                        audioSource={liveOverlay.audioSource || 'radio'}
                        studioAudioOnly={Boolean(liveOverlay.studioAudioOnly)}
                        onStudioAudioStream={handleStudioAudioStream}
                        className="w-full h-full object-contain"
                      />
                      {activeVideoCaption && (
                        <div className="absolute inset-x-4 sm:inset-x-10 bottom-6 sm:bottom-10 z-[155] flex justify-center pointer-events-none">
                          <div className="w-full max-w-3xl pointer-events-auto">
                            <ScriptureOverlayCard
                              text={activeVideoCaption.text}
                              title={activeVideoCaption.title}
                              bgColor={activeVideoCaption.bgColor}
                              textColor={activeVideoCaption.textColor}
                              variant="video-overlay-fullscreen"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )
                )}

                {liveOverlay.type === 'text' && (
                  <div className="flex w-full h-full overflow-y-auto px-4 sm:px-6 py-16">
                    <div className="m-auto min-w-0 w-full max-w-3xl text-center">
                      <ScriptureOverlayCard
                        text={liveOverlay.text}
                        title={liveOverlay.title}
                        bgColor={liveOverlay.bgColor}
                        textColor={liveOverlay.textColor}
                        variant="fullscreen"
                      />
                    </div>
                  </div>
                )}

                {liveSermon && liveSermon.status === 'live' && liveOverlay.type !== 'text' && !activeVideoCaption && (
                  <div className="absolute inset-x-3 sm:inset-x-8 bottom-4 sm:bottom-6 z-[156] flex justify-center pointer-events-none">
                    <div className="pointer-events-auto w-full flex justify-center">
                      <FullscreenTranscriptRibbon
                        sermon={liveSermon}
                        onExpand={() => setSermonModalOpen(true)}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

        {/* Enlarged Program Image Modal */}
        {currentImage && (
          <ImageModal
            isOpen={imageModalOpen}
            onClose={() => setImageModalOpen(false)}
            image={currentImage.image}
            images={currentImage.images}
            name={currentImage.name}
            header={currentImage.header}
            footer={hasSideAds ? '' : currentImage.footer}
            darkMode={darkToggle}
          />
        )}

        {/* Enlarged Overlay Image Modal */}
        {overlayVisibleNow && liveOverlay?.url && liveOverlay.type === 'image' && (
          <ImageModal
            isOpen={overlayImageModalOpen}
            onClose={() => setOverlayImageModalOpen(false)}
            image={liveOverlay.url}
            name={liveOverlay.title || 'Superposición'}
            header={liveOverlay.title}
            footer=""
            darkMode={darkToggle}
          />
        )}

        {/* Enlarged Static Ad Media Modal (Image or Muted Video) */}
        {inspectedAd && inspectedAd.src && (
          <ImageModal
            isOpen={Boolean(inspectedAd)}
            onClose={() => setInspectedAd(null)}
            image={inspectedAd.src}
            mediaType={inspectedAd.mediaType || 'image'}
            poster={inspectedAd.poster}
            name={inspectedAd.title || currentImage?.name || 'Publicidad'}
            header={inspectedAd.badge || 'Publicidad del programa'}
            footer={inspectedAd.subtitle || ''}
            url={inspectedAd.url}
            linkLabel={inspectedAd.linkLabel}
            darkMode={darkToggle}
          />
        )}

        {/* Weekly Schedule Modal */}
        <ScheduleModal
          isOpen={showScheduleModal}
          onClose={() => setShowScheduleModal(false)}
          darkMode={darkToggle}
          schedule={programSchedule}
          scheduleDocument={programasDocument}
          canEdit={adminAuthed}
          onSaveDocument={saveProgramSchedule}
          autoTranscriptProgramIds={autoTranscriptProgramIds}
          liveTranscript={liveSermon}
          transcriptHistory={sermonTranscript?.history || []}
          onOpenTranscript={handleOpenTranscriptFromSchedule}
          initialSelectedProgramId={devPreview?.mode === 'sermon_schedule' ? 'sermon-pastoral' : ''}
        />

        {/* Expanded Sermon Transcript & Summary Reader Modal */}
        {sermonModalOpen && displayedSermon && (
          <SermonTranscriptPanel
            sermon={displayedSermon}
            history={modalHistory}
            variant="modal"
            darkMode={darkToggle}
            onClose={() => {
              setSermonModalOpen(false);
              setSelectedPastSermon(null);
              setSermonModalProgramId('');
            }}
            onOpenBibleSelection={(sel) => {
              setSermonModalOpen(false);
              openBibleAtSelection(sel);
            }}
            onCopyText={copyToClipboard}
            onSelectHistoryId={handleSelectPastSermon}
          />
        )}
      </div>
    </div>
  );
}

export default App;

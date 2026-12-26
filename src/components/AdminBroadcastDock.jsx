/* eslint-disable react/prop-types */
import { useState, useEffect, useRef } from 'react';
import {
  ChevronDownIcon,
  CloseIcon,
  ImageIcon,
  TextIcon,
  YouTubeIcon,
  VideoCamIcon,
  InlineModeIcon,
  MicIcon,
  BookIcon,
  TrashIcon,
  SendIcon,
  ExternalLinkIcon,
  StopIcon,
  GripIcon,
  DockEdgeIcon,
  LayersIcon,
  RecordDotIcon,
  ArchiveIcon,
} from './Icons';
import { DEFAULT_OVERLAY, resolveHexColor } from '../utils/overlayDefaults';
import { hasScriptureHeaderLine, isBibleOverlayText } from '../utils/biblePassage';
import {
  extractIframeSrc,
  isSafeMediaUrl,
  isSameVdoStream,
  isVideoOverlayType,
  resolveLiveBroadcastPair,
  resolveWhipViewerUrl,
  STUDIO_STREAM_ID,
} from '../utils/vdoUrl';
import { InfoTip, OverlayColorControls, OverlayPositionControls, OverlayTextFields } from './OverlayControls';
import LiveBroadcastBar from './LiveBroadcastBar';
import RecordingsLibraryTab from './RecordingsLibraryTab';
import StudioBroadcastTab from './StudioBroadcastTab';

const DOCK_EDGE_KEY = 'hermon_admin_dock_edge';
const VALID_EDGES = ['top', 'bottom', 'left', 'right'];
const LONG_PRESS_MS = 500;
const GRIP_PRESS_MS = 160;
const MOVE_THRESHOLD = 10;
const GRIP_DRAG_THRESHOLD = 4;

const EDGE_META = {
  top: { label: 'Arriba', short: 'Arr' },
  bottom: { label: 'Abajo', short: 'Aba' },
  left: { label: 'Izquierda', short: 'Izq' },
  right: { label: 'Derecha', short: 'Der' },
};

const SOURCE_OPTIONS = [
  { id: 'image', label: 'Imagen', icon: ImageIcon },
  { id: 'text', label: 'Texto', icon: TextIcon },
  { id: 'youtube', label: 'YouTube', icon: YouTubeIcon },
  { id: 'vdoninja', label: 'En Vivo', icon: VideoCamIcon },
  { id: 'studio', label: 'Estudio', icon: MicIcon },
  { id: 'recordings', label: 'Grabaciones', compactLabel: 'Archivo', icon: ArchiveIcon },
];

function readStoredEdge() {
  try {
    const stored = localStorage.getItem(DOCK_EDGE_KEY);
    if (VALID_EDGES.includes(stored)) return stored;
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  return 'top';
}

function saveStoredEdge(edge) {
  try {
    localStorage.setItem(DOCK_EDGE_KEY, edge);
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

/**
 * Aspect-normalized quadrant calculation so top/bottom/left/right snap
 * uniformly across desktop monitors and narrow portrait phones.
 */
function computeNearestEdge(x, y) {
  const vw = window.innerWidth || 1;
  const vh = window.innerHeight || 1;
  const cx = vw / 2;
  const cy = vh / 2;
  const nx = (x - cx) / Math.max(cx, 1);
  const ny = (y - cy) / Math.max(cy, 1);

  if (Math.abs(nx) > Math.abs(ny)) {
    return nx < 0 ? 'left' : 'right';
  }
  return ny < 0 ? 'top' : 'bottom';
}

function getEdgeContainerLayout(edge) {
  const isVert = edge === 'left' || edge === 'right';
  const sb = 'env(safe-area-inset-bottom, 0px)';
  const st = 'env(safe-area-inset-top, 0px)';
  const sl = 'env(safe-area-inset-left, 0px)';
  const sr = 'env(safe-area-inset-right, 0px)';

  const baseClass = isVert
    ? 'fixed inset-y-0 flex items-center pointer-events-none'
    : 'fixed inset-x-0 px-3 sm:px-6 flex justify-center pointer-events-none';

  let style;
  switch (edge) {
    case 'bottom':
      style = { bottom: `calc(${sb} + 0.75rem)` };
      break;
    case 'left':
      style = { left: `calc(${sl} + 0.75rem)` };
      break;
    case 'right':
      style = { right: `calc(${sr} + 0.75rem)` };
      break;
    case 'top':
    default:
      style = { top: `calc(${st} + 0.75rem)` };
      break;
  }

  return { isVert, baseClass, style };
}

const VisibleSwitch = ({ checked, onToggle }) => (
  <div className="flex items-center gap-2">
    <span className="text-xs font-bold text-slate-600 dark:text-slate-300">Visible</span>
    <button
      type="button"
      role="switch"
      aria-checked={!!checked}
      onClick={onToggle}
      className={`inline-flex h-6 w-11 items-center rounded-full transition-colors p-0.5 flex-shrink-0 ${
        checked ? 'bg-emerald-500 justify-end' : 'bg-slate-300 dark:bg-slate-600 justify-start'
      }`}
    >
      <span className="inline-block h-5 w-5 rounded-full bg-white shadow" />
    </button>
  </div>
);

const EdgeDockSwitcher = ({ edge, onSelectEdge, isVertical = false }) => (
  <div
    data-no-drag="true"
    role="group"
    aria-label="Posición del panel"
    className={`glass-inner p-1 rounded-xl flex items-center gap-0.5 ${
      isVertical ? 'w-full justify-between' : 'w-full sm:w-auto justify-between sm:justify-start'
    }`}
  >
    {VALID_EDGES.map((targetEdge) => {
      const active = edge === targetEdge;
      const meta = EDGE_META[targetEdge];
      return (
        <button
          key={targetEdge}
          type="button"
          onClick={() => onSelectEdge(targetEdge)}
          aria-pressed={active}
          aria-label={`Anclar panel ${meta.label.toLowerCase()}`}
          title={`Mover panel a: ${meta.label}`}
          className={`flex items-center justify-center gap-1 rounded-lg text-[11px] font-bold transition-all focus:outline-none focus:ring-2 focus:ring-amber-400 ${
            isVertical ? 'flex-1 py-1.5 px-1.5' : 'flex-1 sm:flex-none py-1.5 px-2'
          } ${
            active
              ? 'btn-opal-gold shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:bg-white/45 dark:hover:bg-white/10'
          }`}
        >
          <DockEdgeIcon edge={targetEdge} className="w-3.5 h-3.5 flex-shrink-0" />
          <span className={isVertical ? '' : 'sm:hidden'}>{meta.short}</span>
        </button>
      );
    })}
  </div>
);

/**
 * Repositionable dock for the Broadcast Admin Panel supporting top, bottom, left, and right
 * edges via long-press, drag grip handle, or direct edge switcher buttons.
 */
const AdminBroadcastDock = ({
  adminOpen,
  adminEnter,
  setAdminOpen,
  adminAuthed,
  setAdminAuthed,
  adminLoggingIn = false,
  adminLogin,
  onClearSession,
  onNotify,
  adminUserInput,
  setAdminUserInput,
  adminPassInput,
  setAdminPassInput,
  adminMinimized,
  setAdminMinimized,
  liveOverlay,
  draftOverlay,
  setDraftOverlay,
  dispatchOverlayAction,
  overlayBusy = false,
  cameraTabOpen,
  setCameraTabOpen,
  externalMode,
  setExternalMode,
  controlsMinimized,
  setControlsMinimized,
  customVdoLink,
  setCustomVdoLink,
  cameraWindow,
  pkgVersion,
  onOpenBible,
  recordingSnapshot = null,
  recordingBusy = false,
  programs = [],
  currentProgramName = '',
  onStartRecording,
  onStopRecording,
  onUpdateRecording,
  onDeleteRecording,
  onDownloadRecording,
  onRefreshRecordings,
}) => {
  const [edge, setEdge] = useState(readStoredEdge);
  const [dragState, setDragState] = useState('idle'); // 'idle' | 'pressing' | 'dragging' | 'snapping'
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [previewEdge, setPreviewEdge] = useState(edge);
  const [honeypot, setHoneypot] = useState('');
  const [textDisplayMode, setTextDisplayMode] = useState('over_video');
  const [specialTab, setSpecialTab] = useState(''); // '' | 'studio' | 'recordings'
  const [studioActive, setStudioActive] = useState(false);
  const [recElapsedSec, setRecElapsedSec] = useState(0);
  const [lockedCameraPushUrl, setLockedCameraPushUrl] = useState('');
  const dockRef = useRef(null);
  const honeypotRef = useRef(null);
  const dragRef = useRef({
    startX: 0,
    startY: 0,
    currentX: 0,
    currentY: 0,
    startRect: null,
    isGrip: false,
    timer: null,
  });

  const beginDrag = (x, y) => {
    const rect = dockRef.current?.getBoundingClientRect();
    dragRef.current.startRect = rect
      ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
      : { left: 0, top: 0, width: 320, height: 180 };
    setDragState('dragging');
    setPreviewEdge(computeNearestEdge(x, y));
  };

  const selectEdge = (nextEdge) => {
    if (!VALID_EDGES.includes(nextEdge)) return;
    setDragState('snapping');
    setEdge(nextEdge);
    setPreviewEdge(nextEdge);
    saveStoredEdge(nextEdge);
    setTimeout(() => {
      setDragState((curr) => (curr === 'snapping' ? 'idle' : curr));
    }, 280);
  };

  useEffect(() => {
    if (!adminOpen) setHoneypot('');
  }, [adminOpen]);

  const activeRec = recordingSnapshot?.active || null;
  const activeRecStartedAt = activeRec?.status === 'recording' ? activeRec.startedAt : '';

  useEffect(() => {
    if (!activeRecStartedAt) {
      setRecElapsedSec(0);
      return undefined;
    }
    const startMs = new Date(activeRecStartedAt).getTime();
    const tick = () => setRecElapsedSec(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [activeRecStartedAt]);

  // Lock the camera push URL (including optional MediaMTX WHIP mirror) while the iframe is open
  // so SSE recording updates never reload an active camera stream.
  useEffect(() => {
    if (!cameraTabOpen) {
      setLockedCameraPushUrl('');
      return;
    }
    setLockedCameraPushUrl((prev) => {
      if (prev) return prev;
      return resolveLiveBroadcastPair(customVdoLink, recordingSnapshot?.whipPublishBase).pushUrl;
    });
  }, [cameraTabOpen, customVdoLink, recordingSnapshot?.whipPublishBase]);

  // Recover automatically if the operator manually closes the delegated external camera tab
  useEffect(() => {
    if (!externalMode) return undefined;
    const timer = setInterval(() => {
      if (cameraWindow.current && cameraWindow.current.closed) {
        cameraWindow.current = null;
        setExternalMode(false);
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [externalMode, cameraWindow, setExternalMode]);

  useEffect(() => {
    if (dragState !== 'dragging') return undefined;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [dragState]);

  const handlersRef = useRef({ onMove: () => {}, onUp: () => {} });

  handlersRef.current.onMove = (e) => {
    const d = dragRef.current;
    if (dragState === 'pressing') {
      const dist = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
      if (d.isGrip) {
        if (dist >= GRIP_DRAG_THRESHOLD) {
          clearTimeout(d.timer);
          d.timer = null;
          beginDrag(e.clientX, e.clientY);
        }
      } else if (dist > MOVE_THRESHOLD) {
        clearTimeout(d.timer);
        d.timer = null;
        setDragState('idle');
      }
      return;
    }

    if (dragState === 'dragging') {
      d.currentX = e.clientX;
      d.currentY = e.clientY;
      setPreviewEdge(computeNearestEdge(e.clientX, e.clientY));

      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      const sr = d.startRect || { left: 0, top: 0, width: 320, height: 180 };

      const targetX = e.clientX - d.startX;
      const targetY = e.clientY - d.startY;
      const minX = 8 - sr.left;
      const maxX = Math.max(minX, vw - sr.width - 8 - sr.left);
      const minY = 8 - sr.top;
      const maxY = Math.max(minY, vh - sr.height - 8 - sr.top);

      setDragOffset({
        x: Math.max(minX, Math.min(maxX, targetX)),
        y: Math.max(minY, Math.min(maxY, targetY)),
      });
    }
  };

  handlersRef.current.onUp = (e) => {
    const d = dragRef.current;
    clearTimeout(d.timer);
    d.timer = null;

    if (dragState === 'pressing') {
      setDragState('idle');
      return;
    }

    if (dragState === 'dragging') {
      const targetEdge = computeNearestEdge(e.clientX, e.clientY);
      setDragOffset({ x: 0, y: 0 });
      selectEdge(targetEdge);
    }
  };

  useEffect(() => {
    if (dragState !== 'pressing' && dragState !== 'dragging') return undefined;
    const handleMove = (e) => handlersRef.current.onMove(e);
    const handleUp = (e) => handlersRef.current.onUp(e);
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [dragState]);

  const handleHeaderPointerDown = (e) => {
    if (dragState !== 'idle') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const isGrip = Boolean(e.target.closest('[data-dock-grip]'));
    if (!isGrip && e.target.closest('button, a, input, textarea, select, [data-no-drag]')) {
      return;
    }

    const d = dragRef.current;
    d.startX = e.clientX;
    d.startY = e.clientY;
    d.currentX = e.clientX;
    d.currentY = e.clientY;
    d.isGrip = isGrip;
    setDragState('pressing');

    clearTimeout(d.timer);
    d.timer = setTimeout(() => {
      if (dragRef.current.timer) {
        dragRef.current.timer = null;
        beginDrag(d.currentX, d.currentY);
      }
    }, isGrip ? GRIP_PRESS_MS : LONG_PRESS_MS);
  };

  if (!adminOpen) return null;

  const isVertical = edge === 'left' || edge === 'right';
  const isVerticalRail = isVertical && adminMinimized;
  const { baseClass, style: containerPosStyle } = getEdgeContainerLayout(edge);
  const vdoPair = resolveLiveBroadcastPair(customVdoLink, recordingSnapshot?.whipPublishBase);
  const hasLiveContent = Boolean(
    liveOverlay?.type === 'text' ? liveOverlay?.text?.trim() : liveOverlay?.url?.trim()
  );
  const isLiveOnAir = Boolean(liveOverlay?.visible && hasLiveContent);
  const hasPausedContent = Boolean(!liveOverlay?.visible && hasLiveContent);
  const hasAnythingToStop = isLiveOnAir || hasPausedContent || Boolean(liveOverlay?.previousSource);
  const hasLiveVideo = Boolean(
    liveOverlay?.visible && isVideoOverlayType(liveOverlay?.type) && liveOverlay?.url?.trim()
  );
  const isThisVdoLive = Boolean(
    liveOverlay?.visible && liveOverlay?.type === 'vdoninja' && isSameVdoStream(liveOverlay?.url, vdoPair.viewUrl)
  );
  const isTextOverVideoMode = draftOverlay.type === 'text' && hasLiveVideo && textDisplayMode === 'over_video';
  const imageUrlValue = draftOverlay.imageUrl ?? (draftOverlay.type === 'image' ? draftOverlay.url : '');
  const youtubeUrlValue = draftOverlay.youtubeUrl ?? (draftOverlay.type === 'youtube' ? draftOverlay.url : '');

  const updateFields = (fields) => setDraftOverlay((o) => ({ ...o, ...fields }));
  const updatePlainTextFields = (fields) =>
    setDraftOverlay((o) => ({
      ...o,
      ...fields,
      // Editing text directly in the broadcast dock is a plain announcement unless
      // the text itself still begins with a structured (RVR1960) header.
      ...(fields.text !== undefined && !hasScriptureHeaderLine(fields.text) ? { title: '' } : {}),
    }));
  const isRecordingsTab = specialTab === 'recordings';
  const isStudioTab = specialTab === 'studio';
  const selectSourceType = (nextType) => {
    if (nextType === 'recordings' || nextType === 'studio') {
      setSpecialTab(nextType);
      return;
    }
    setSpecialTab('');
    setDraftOverlay((o) => {
      if (nextType === 'text' && o.type !== 'text') {
        const hadStaleBible = isBibleOverlayText(o.text, o.title);
        if (hadStaleBible && !hasScriptureHeaderLine(o.text)) {
          return {
            ...o,
            type: 'text',
            title: '',
            text: o.text || '',
            bgColor: DEFAULT_OVERLAY.bgColor,
            textColor: DEFAULT_OVERLAY.textColor,
          };
        }
      }
      return { ...o, type: nextType };
    });
  };

  const studioViewUrl =
    resolveWhipViewerUrl(recordingSnapshot?.whipPublishBase, STUDIO_STREAM_ID) ||
    `https://vdo.ninja/?view=${STUDIO_STREAM_ID}&autoplay=1`;

  const publishVdoLive = async ({ withRecording = false, visible = true } = {}) => {
    const effectiveViewUrl = vdoPair.viewUrl;
    if (customVdoLink.trim() && !isSafeMediaUrl(effectiveViewUrl)) {
      onNotify?.('Ingresa un enlace válido de VDO.ninja', 'error');
      return;
    }
    const saved = await dispatchOverlayAction(
      'publish_media',
      {
        type: 'vdoninja',
        url: effectiveViewUrl,
        position: draftOverlay.position,
        visible,
      },
      visible
        ? withRecording
          ? 'Video en vivo al aire · iniciando grabación'
          : 'Video en vivo al aire'
        : 'Video guardado en pausa (oculto)'
    );
    if (saved && withRecording && !activeRec) {
      await onStartRecording?.({ streamId: vdoPair.streamId || 'radiohermon_live', audioSource: 'radio' });
    }
  };

  const publishStudioLive = async ({
    withRecording = false,
    visible = true,
    audioSource = 'radio',
    studioAudioOnly = false,
    streamId = STUDIO_STREAM_ID,
  } = {}) => {
    const targetViewUrl =
      resolveWhipViewerUrl(recordingSnapshot?.whipPublishBase, streamId) ||
      `https://vdo.ninja/?view=${encodeURIComponent(streamId)}&autoplay=1`;
    const saved = await dispatchOverlayAction(
      'publish_media',
      {
        type: 'vdoninja',
        url: targetViewUrl,
        position: draftOverlay.position,
        visible,
        audioSource,
        studioAudioOnly,
      },
      visible
        ? withRecording
          ? audioSource === 'studio'
            ? 'Estudio al aire con audio en vivo · grabando'
            : 'Estudio al aire · iniciando grabación'
          : audioSource === 'studio'
            ? 'Estudio al aire con audio en vivo'
            : 'Estudio al aire'
        : 'Estudio guardado en pausa'
    );
    if (saved && withRecording && !activeRec) {
      await onStartRecording?.({ streamId, audioSource, studioAudioOnly });
    }
  };

  const formatRecTimer = (sec) => {
    const t = Math.max(0, Number(sec || 0));
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    const s = t % 60;
    const p = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${p(h)}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
  };

  const renderBibleButton = (sizeClass) =>
    adminAuthed && (
      <button
        type="button"
        onClick={onOpenBible}
        aria-label="Abrir Biblia"
        title="Abrir Biblia"
        className={`${sizeClass} rounded-xl glass-pill flex items-center justify-center text-slate-600 dark:text-slate-200 hover-accent-icon focus:outline-none focus:ring-2 focus:ring-amber-400`}
      >
        <BookIcon className="w-4 h-4" />
      </button>
    );

  const resetOverlay = async () => {
    if (!hasAnythingToStop) return;
    const saved = await dispatchOverlayAction(
      'stop_all',
      {},
      isLiveOnAir ? 'Transmisión detenida' : 'Transmisión en pausa quitada'
    );
    if (saved) {
      setCustomVdoLink('');
      setDraftOverlay((o) => ({
        ...DEFAULT_OVERLAY,
        visible: true,
        type: o.type,
        imageUrl: '',
        youtubeUrl: '',
      }));
    }
  };

  const closeAdminDock = async () => {
    const isStudioChannelLive = Boolean(
      liveOverlay?.visible &&
        liveOverlay?.type === 'vdoninja' &&
        studioViewUrl &&
        isSameVdoStream(liveOverlay?.url, studioViewUrl)
    );
    if ((cameraTabOpen && isThisVdoLive) || (studioActive && isStudioChannelLive)) {
      const ok = window.confirm(
        studioActive && isStudioChannelLive
          ? 'Tienes el Estudio en vivo desde este panel. Si lo cierras se detendrá la transmisión y el audio volverá a la radio FM. ¿Deseas cerrar y detener el Estudio?'
          : 'Tienes la cámara en vivo desde este panel. Si lo cierras se detendrá la transmisión de video. ¿Deseas cerrar y detener la cámara?'
      );
      if (!ok) return;
      await dispatchOverlayAction('stop_all', {}, 'Panel cerrado y transmisión detenida');
    }
    setCameraTabOpen(false);
    setStudioActive(false);
    setExternalMode(false);
    if (cameraWindow.current) {
      cameraWindow.current.close();
      cameraWindow.current = null;
    }
    setAdminOpen(false);
    setAdminAuthed(false);
    setAdminMinimized(false);
    onClearSession?.();
  };

  const renderEnterAnim = () => {
    if (adminEnter) return 'opacity-100 translate-x-0 translate-y-0 scale-100';
    if (edge === 'left') return 'opacity-0 -translate-x-4 scale-95';
    if (edge === 'right') return 'opacity-0 translate-x-4 scale-95';
    if (edge === 'bottom') return 'opacity-0 translate-y-4 scale-95';
    return 'opacity-0 -translate-y-4 scale-95';
  };

  const renderDockContent = () => {
    const activeTabId = specialTab || draftOverlay.type;
    const recordingsCount = recordingSnapshot?.recordings?.length || 0;

    return (
    <div className="space-y-4">
      {/* Live Synchronized Status, Recording Pill & Recent Sources Bar (PC 1 <-> PC 2)
          Avoid duplicating the active recording bar when the active tab already owns its own REC control. */}
      <LiveBroadcastBar
        liveOverlay={liveOverlay}
        activeRecording={
          isRecordingsTab ||
          (isStudioTab && studioActive) ||
          (!specialTab && draftOverlay.type === 'vdoninja' && cameraTabOpen)
            ? null
            : activeRec
        }
        recElapsedSec={recElapsedSec}
        recordingBusy={recordingBusy}
        busy={overlayBusy}
        isVertical={isVertical}
        onToggleVisible={(visible) =>
          dispatchOverlayAction('set_visibility', { visible }, visible ? 'Transmisión reanudada' : 'Transmisión en pausa')
        }
        onTogglePosition={(position) =>
          dispatchOverlayAction(
            'set_position',
            { position },
            position === 'fullscreen' ? 'Modo pantalla completa' : 'Modo integrado'
          )
        }
        onClearCaption={() => dispatchOverlayAction('clear_text', {}, 'Texto quitado del video')}
        onReturnAudioToRadio={() =>
          dispatchOverlayAction('set_audio_source', { audioSource: 'radio' }, 'Audio devuelto a Radio 95.3 FM')
        }
        onRestorePrevious={() =>
          dispatchOverlayAction(
            'restore_previous',
            {},
            `Volviendo a ${liveOverlay?.previousSource?.label || 'origen anterior'}`
          )
        }
        onRestoreRecent={(id) => {
          const target = liveOverlay?.recentSources?.find((item) => item.id === id);
          dispatchOverlayAction('restore_recent', { id }, target ? `Al aire: ${target.label}` : 'Fuente restaurada');
        }}
        onRemoveRecent={(id) => dispatchOverlayAction('remove_recent', { id }, '')}
        onClearRecent={() => dispatchOverlayAction('clear_recent', {}, 'Lista de recientes limpiada')}
        onStopAll={() =>
          dispatchOverlayAction('stop_all', {}, isLiveOnAir ? 'Transmisión detenida' : 'Transmisión en pausa quitada')
        }
        onStopRecording={onStopRecording}
      />

      {/* Row 1: Responsive 6-Tab Nav (3x2 grid on mobile, 2x3 on vertical dock, inline row on desktop) + Position/Fit */}
      <div className={isVertical ? 'space-y-2.5' : 'flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-3'}>
        <div
          className={`glass-inner p-1 rounded-2xl max-w-full ${
            isVertical
              ? 'grid grid-cols-2 gap-1'
              : 'grid grid-cols-3 gap-1 sm:flex sm:items-center sm:flex-wrap'
          }`}
        >
          {SOURCE_OPTIONS.map((opt) => {
            const IconComp = opt.icon;
            const isActiveTab = activeTabId === opt.id;
            const isRecTab = opt.id === 'recordings';
            const isStudioOpt = opt.id === 'studio';
            return (
              <button
                key={opt.id}
                type="button"
                title={opt.label}
                onClick={() => selectSourceType(opt.id)}
                className={`relative flex items-center justify-center gap-1 sm:gap-1.5 rounded-xl font-bold whitespace-nowrap transition-all ${
                  isVertical
                    ? 'px-2.5 py-2 text-xs'
                    : 'px-1.5 py-2.5 sm:px-3 sm:py-2 text-[10.5px] min-[375px]:text-[11px] sm:text-xs sm:flex-shrink-0'
                } ${
                  isActiveTab
                    ? 'btn-opal-gold'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/40 dark:hover:bg-white/5'
                }`}
              >
                <IconComp className="w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0" />
                {opt.compactLabel && !isVertical ? (
                  <>
                    <span className="min-[410px]:hidden">{opt.compactLabel}</span>
                    <span className="hidden min-[410px]:inline">{opt.label}</span>
                  </>
                ) : (
                  <span className="truncate">{opt.label}</span>
                )}
                {isStudioOpt && studioActive && (
                  <span className="absolute top-1 right-1 sm:static w-2 h-2 rounded-full bg-emerald-500 animate-pulse flex-shrink-0" />
                )}
                {isRecTab && activeRec && (
                  <span className="absolute top-1 right-1 sm:static w-2 h-2 rounded-full bg-red-500 animate-pulse flex-shrink-0" />
                )}
                {isRecTab && !activeRec && recordingsCount > 0 && (
                  <span className="hidden sm:inline text-[10px] opacity-75">({recordingsCount})</span>
                )}
              </button>
            );
          })}
        </div>

        {!isRecordingsTab && !(isTextOverVideoMode && !specialTab) && (
          <>
            {!isVertical && <div className="hidden sm:block w-px h-7 bg-slate-200/70 dark:bg-white/10" />}
            <OverlayPositionControls
              value={draftOverlay.position}
              onChange={(position) => updateFields({ position })}
              isVertical={isVertical}
            />
          </>
        )}

        {!specialTab && draftOverlay.type === 'image' && (
          <>
            {!isVertical && <div className="hidden sm:block w-px h-7 bg-slate-200/70 dark:bg-white/10" />}
            <div
              className={`glass-inner p-1 rounded-2xl ${
                isVertical ? 'grid grid-cols-2 gap-1' : 'flex items-center gap-1'
              }`}
            >
              <button
                type="button"
                onClick={() => setDraftOverlay((o) => ({ ...o, fit: 'contain' }))}
                className={`px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                  draftOverlay.fit === 'contain'
                    ? 'pill-gold-soft'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/30 dark:hover:bg-white/5'
                }`}
              >
                Contener
              </button>
              <button
                type="button"
                onClick={() => setDraftOverlay((o) => ({ ...o, fit: 'cover' }))}
                className={`px-3 py-2 rounded-xl text-xs font-bold transition-all ${
                  draftOverlay.fit === 'cover'
                    ? 'pill-gold-soft'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/30 dark:hover:bg-white/5'
                }`}
              >
                Cubrir
              </button>
            </div>
          </>
        )}
      </div>

      {/* Content Inputs */}
      <div className="space-y-3">
        {isRecordingsTab && (
          <RecordingsLibraryTab
            snapshot={recordingSnapshot}
            busy={recordingBusy}
            recElapsedSec={recElapsedSec}
            programs={programs}
            currentProgramName={currentProgramName}
            defaultStreamId={vdoPair.streamId || 'radiohermon_live'}
            isVertical={isVertical}
            onStartRecording={onStartRecording}
            onStopRecording={onStopRecording}
            onUpdateRecording={onUpdateRecording}
            onDeleteRecording={onDeleteRecording}
            onDownloadRecording={onDownloadRecording}
            onRefresh={onRefreshRecordings}
          />
        )}

        {!specialTab && draftOverlay.type === 'text' && (
          <div className="space-y-3">
            <OverlayTextFields value={draftOverlay} onChange={updatePlainTextFields} />
            {hasLiveVideo && (
              <div className="glass-inner rounded-2xl p-2.5 space-y-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                  <LayersIcon className="w-3.5 h-3.5" />
                  Video activo al aire: elige cómo mostrar este texto
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5" role="group" aria-label="Modo respecto al video">
                  <button
                    type="button"
                    aria-pressed={textDisplayMode === 'over_video'}
                    onClick={() => setTextDisplayMode('over_video')}
                    className={`px-3 py-2 rounded-xl text-left text-xs font-bold transition-all ${
                      textDisplayMode === 'over_video'
                        ? 'pill-gold-soft ring-1 ring-amber-400/50'
                        : 'glass-pill text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Sobre el video
                    <span className="block text-[10px] font-medium opacity-80">Sin cortar el stream</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={textDisplayMode === 'replace'}
                    onClick={() => setTextDisplayMode('replace')}
                    className={`px-3 py-2 rounded-xl text-left text-xs font-bold transition-all ${
                      textDisplayMode === 'replace'
                        ? 'pill-gold-soft ring-1 ring-amber-400/50'
                        : 'glass-pill text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Reemplazar pantalla
                    <span className="block text-[10px] font-medium opacity-80">Guarda el video para volver</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {!specialTab && draftOverlay.type === 'image' && (
          <div className={`grid grid-cols-1 gap-3 ${!isVertical ? 'lg:grid-cols-2' : ''}`}>
            <div>
              <label className="inline-flex items-center text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                URL de imagen
                <InfoTip text="Pega un enlace directo a una imagen (JPG, PNG, GIF, etc.)" />
              </label>
              <input
                type="text"
                value={imageUrlValue}
                onChange={(e) => {
                  const val = e.target.value;
                  const clean = extractIframeSrc(val);
                  if (clean.includes('vdo.ninja') || clean.includes('obs.ninja')) {
                    setCustomVdoLink(val);
                    setDraftOverlay((o) => ({ ...o, type: 'vdoninja', url: val }));
                  } else if (clean.includes('youtube.com') || clean.includes('youtu.be') || clean.includes('youtube-nocookie.com')) {
                    setDraftOverlay((o) => ({ ...o, type: 'youtube', youtubeUrl: val, url: val }));
                  } else {
                    setDraftOverlay((o) => ({ ...o, imageUrl: val, url: val }));
                  }
                }}
                placeholder="https://ejemplo.com/imagen.jpg"
                className="w-full glass-inner px-3.5 py-2.5 rounded-xl text-sm text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <div>
              <label className="inline-flex items-center text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Texto superpuesto
                <InfoTip text="Texto que aparecerá sobre la imagen." />
              </label>
              <input
                type="text"
                value={draftOverlay.text || ''}
                onChange={(e) => setDraftOverlay((o) => ({ ...o, text: e.target.value }))}
                placeholder="Texto sobre la imagen..."
                className="w-full glass-inner px-3.5 py-2.5 rounded-xl text-sm text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
            </div>

            <div className={!isVertical ? 'lg:col-span-2' : ''}>
              <OverlayColorControls
                value={draftOverlay}
                onChange={updateFields}
                bgTip="Color de fondo del texto sobre la imagen."
                textTip="Color del texto sobre la imagen."
              />
            </div>
          </div>
        )}

        {/* Original Cabina "En Vivo" tab (100% preserved untouched; kept mounted so VDO.ninja never drops) */}
        <div className={!specialTab && draftOverlay.type === 'vdoninja' ? 'space-y-3' : 'hidden'}>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label className="inline-flex items-center text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Transmisión en Vivo (VDO.ninja · Cabina)
              <InfoTip text="Activa la cámara en la PC de cabina. Otros dispositivos con tu cuenta podrán controlar overlays y volver a este video sin cortarlo." />
            </label>
            {customVdoLink.trim() && (
              <span className="pill-gold-soft px-2 py-0.5 rounded-full text-[10px] font-bold">
                Canal: {vdoPair.streamId || 'personalizado'}
              </span>
            )}
          </div>

          {!cameraTabOpen ? (
            <button
              type="button"
              onClick={() => setCameraTabOpen(true)}
              className="btn-opal-gold w-full flex flex-col items-center justify-center py-6 rounded-2xl transition-transform hover:scale-[1.01] focus:outline-none focus:ring-2 focus:ring-amber-400"
            >
              <VideoCamIcon className="w-8 h-8 mb-1.5" />
              <span className="font-bold text-sm">Activar Cámara</span>
            </button>
          ) : (
            <div className="relative w-full aspect-video max-h-56 md:max-h-72 rounded-2xl overflow-hidden bg-slate-900 border-2 border-white/70 dark:border-white/15 shadow-xl">
              <div className="absolute top-2.5 right-2.5 z-20">
                {externalMode ? (
                  <button
                    type="button"
                    onClick={() => {
                      setExternalMode(false);
                      if (cameraWindow.current) {
                        cameraWindow.current.close();
                        cameraWindow.current = null;
                      }
                    }}
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-amber-500/90 hover:bg-amber-600 text-white flex items-center justify-center shadow-lg backdrop-blur-md"
                    title="Recuperar iframe local"
                  >
                    <InlineModeIcon className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      const targetPushUrl = lockedCameraPushUrl || vdoPair.pushUrl;
                      const win = window.open(targetPushUrl, '_blank');
                      if (!win) {
                        onNotify?.('El navegador bloqueó la ventana emergente. Permite pop-ups para delegar la cámara.', 'error');
                        return;
                      }
                      cameraWindow.current = win;
                      setExternalMode(true);
                    }}
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-black/55 hover:bg-black/80 border border-white/25 text-white flex items-center justify-center shadow-lg backdrop-blur-md"
                    title="Delegar a otra pestaña"
                  >
                    <ExternalLinkIcon />
                  </button>
                )}
              </div>

              {externalMode ? (
                <div className="w-full h-full flex flex-col items-center justify-center p-4 sm:p-6 text-center text-slate-300 bg-slate-900">
                  <h3 className="text-sm font-bold text-white mb-1">Cámara Delegada</h3>
                  <p className="text-xs text-slate-400 max-w-xs leading-relaxed">
                    Estás emitiendo desde otra pestaña para evitar conflictos de recursos locales.
                  </p>
                </div>
              ) : (
                <iframe
                  src={lockedCameraPushUrl || vdoPair.pushUrl}
                  allow="camera; microphone; autoplay; fullscreen"
                  className="w-full h-full object-cover border-none"
                  title="VDO.ninja Camera Preview"
                />
              )}

              {!controlsMinimized ? (
                <div
                  className={`glass-shell-dark absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center justify-center rounded-full shadow-2xl z-10 ${
                    isVertical ? 'gap-1.5 px-2.5 py-1.5' : 'gap-2 px-3 py-2'
                  }`}
                >
                  {isThisVdoLive ? (
                    <>
                      <button
                        type="button"
                        disabled={overlayBusy}
                        onClick={() => dispatchOverlayAction('set_visibility', { visible: false }, 'Transmisión en pausa')}
                        className="px-3 py-1.5 rounded-full bg-amber-500 hover:bg-amber-400 text-white text-xs font-extrabold whitespace-nowrap disabled:opacity-50"
                        title="Pausar Transmisión"
                      >
                        Pausar
                      </button>
                      {activeRec ? (
                        <button
                          type="button"
                          disabled={recordingBusy || activeRec.status === 'processing'}
                          onClick={onStopRecording}
                          className="px-3 py-1.5 rounded-full bg-red-600/90 hover:bg-red-500 text-white text-xs font-extrabold whitespace-nowrap flex items-center gap-1 disabled:opacity-50"
                          title="Detener y guardar grabación sin cortar el video en vivo"
                        >
                          <StopIcon className="w-3 h-3" />
                          <span>REC {formatRecTimer(recElapsedSec)}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={recordingBusy}
                          onClick={() => onStartRecording?.({ streamId: vdoPair.streamId || 'radiohermon_live', audioSource: 'radio' })}
                          className="px-3 py-1.5 rounded-full bg-red-600/90 hover:bg-red-500 text-white text-xs font-extrabold whitespace-nowrap flex items-center gap-1 disabled:opacity-50"
                          title="Grabar esta transmisión (Video + Audio)"
                        >
                          <RecordDotIcon className="w-3 h-3" />
                          <span>Grabar</span>
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={overlayBusy}
                        onClick={() => publishVdoLive({ withRecording: false, visible: true })}
                        className="px-3 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-extrabold whitespace-nowrap disabled:opacity-50"
                        title="Solo transmitir en vivo"
                      >
                        Transmitir
                      </button>
                      {!activeRec && (
                        <button
                          type="button"
                          disabled={overlayBusy || recordingBusy}
                          onClick={() => publishVdoLive({ withRecording: true, visible: true })}
                          className="px-3 py-1.5 rounded-full bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold whitespace-nowrap flex items-center gap-1 disabled:opacity-50"
                          title="Transmitir en vivo y grabar comprimido (Video + Audio)"
                        >
                          <RecordDotIcon className="w-3 h-3 flex-shrink-0" />
                          {isVertical ? (
                            <span>+ Grabar</span>
                          ) : (
                            <>
                              <span className="hidden sm:inline">Transmitir y Grabar</span>
                              <span className="sm:hidden">+ Grabar</span>
                            </>
                          )}
                        </button>
                      )}
                    </>
                  )}

                  <button
                    type="button"
                    disabled={overlayBusy}
                    onClick={async () => {
                      const shouldStopRec =
                        Boolean(activeRec && activeRec.status === 'recording') &&
                        window.confirm('También hay una grabación en curso. ¿Detener y guardar la grabación también?');
                      setCameraTabOpen(false);
                      setExternalMode(false);
                      if (cameraWindow.current) {
                        cameraWindow.current.close();
                        cameraWindow.current = null;
                      }
                      if (isThisVdoLive) {
                        await dispatchOverlayAction('stop_all', {}, 'Cámara cerrada y transmisión detenida');
                      }
                      if (shouldStopRec) {
                        await onStopRecording?.();
                      }
                    }}
                    className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-red-600 hover:bg-red-500 text-white flex items-center justify-center shadow flex-shrink-0 disabled:opacity-50"
                    title="Cerrar Cámara"
                  >
                    <StopIcon />
                  </button>

                  <div className="w-px h-5 bg-white/20" />

                  <button
                    type="button"
                    onClick={() => setControlsMinimized(true)}
                    className="w-7 h-7 rounded-full text-white/75 hover:text-white flex items-center justify-center flex-shrink-0"
                    title="Minimizar Controles"
                  >
                    <ChevronDownIcon />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setControlsMinimized(false)}
                  className="glass-shell-dark absolute bottom-3 right-3 w-9 h-9 rounded-full text-white flex items-center justify-center shadow-lg z-10 rotate-180"
                  title="Restaurar Controles"
                >
                  <ChevronDownIcon />
                </button>
              )}

              {isThisVdoLive && (
                <div className="absolute top-2.5 left-2.5 bg-red-600/95 text-white text-[11px] font-extrabold px-2.5 py-1 rounded-xl shadow flex items-center gap-1.5 z-10">
                  <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                  AL AIRE
                </div>
              )}
            </div>
          )}
        </div>

        {/* New Independent "Estudio" tab (kept mounted via CSS so active remote WHIP stream never drops) */}
        <StudioBroadcastTab
          visible={isStudioTab}
          isVertical={isVertical}
          liveOverlay={liveOverlay}
          overlayBusy={overlayBusy}
          recordingBusy={recordingBusy}
          activeRec={activeRec}
          recElapsedSec={recElapsedSec}
          whipPublishBase={recordingSnapshot?.whipPublishBase || ''}
          studioViewUrl={studioViewUrl}
          onStudioActiveChange={setStudioActive}
          onNotify={onNotify}
          dispatchOverlayAction={dispatchOverlayAction}
          onStartRecording={onStartRecording}
          onStopRecording={onStopRecording}
          onPublishStudioLive={publishStudioLive}
        />

        {!specialTab && draftOverlay.type === 'youtube' && (
          <div>
            <label className="inline-flex items-center text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
              URL de YouTube
              <InfoTip text="Pega un enlace de YouTube (watch, youtu.be, /live/ o /shorts/)" />
            </label>
            <input
              type="text"
              value={youtubeUrlValue}
              onChange={(e) => {
                const val = e.target.value;
                const clean = extractIframeSrc(val);
                if (clean.includes('vdo.ninja') || clean.includes('obs.ninja')) {
                  setCustomVdoLink(val);
                  setDraftOverlay((o) => ({ ...o, type: 'vdoninja', url: val }));
                } else {
                  setDraftOverlay((o) => ({ ...o, youtubeUrl: val, url: val }));
                }
              }}
              placeholder="https://youtu.be/... o https://youtube.com/live/..."
              className="w-full glass-inner px-3.5 py-2.5 rounded-xl text-sm text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>
        )}
      </div>

      {/* Actions Footer (hidden on Grabaciones and Estudio tabs since their actions live inline) */}
      {isRecordingsTab || isStudioTab ? null : draftOverlay.type === 'vdoninja' ? (
        <details className="group glass-inner rounded-2xl overflow-hidden">
          <summary className="flex items-center justify-between gap-2 p-3 cursor-pointer text-xs font-bold text-slate-700 dark:text-slate-200 select-none">
            <span>Controles Manuales (Link VDO.ninja / Visible / Transmitir)</span>
            <span className="transition-transform group-open:rotate-180 flex-shrink-0">
              <ChevronDownIcon />
            </span>
          </summary>
          <div className="p-3.5 space-y-3 border-t border-slate-200/70 dark:border-white/10">
            <div>
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                Link personalizado de VDO.ninja (opcional)
              </label>
              <input
                type="text"
                value={customVdoLink}
                onChange={(e) => {
                  setCustomVdoLink(e.target.value);
                  setDraftOverlay((o) => ({ ...o, url: e.target.value }));
                }}
                placeholder="https://vdo.ninja/?view=... o ?push=..."
                className="mt-1 w-full glass-inner px-3 py-2 rounded-xl text-xs font-mono text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
              {customVdoLink.trim() && (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 break-all">
                  Oyentes verán: <span className="font-mono">{vdoPair.viewUrl}</span>
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-2 items-center justify-between pt-2 border-t border-slate-200/70 dark:border-white/10">
              <VisibleSwitch
                checked={draftOverlay.visible !== false}
                onToggle={() => setDraftOverlay((o) => ({ ...o, visible: o.visible === false }))}
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={overlayBusy || !hasAnythingToStop}
                  onClick={resetOverlay}
                  className="glass-pill px-3 py-2 rounded-xl text-red-600 dark:text-red-400 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
                  title={hasAnythingToStop ? 'Detener transmisión' : 'No hay transmisión activa'}
                >
                  <TrashIcon /> Detener
                </button>
                <button
                  type="button"
                  disabled={overlayBusy}
                  onClick={() => publishVdoLive({ withRecording: false, visible: draftOverlay.visible !== false })}
                  className="btn-opal-gold px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  <SendIcon /> {draftOverlay.visible !== false ? 'Transmitir' : 'Guardar en pausa'}
                </button>
                {draftOverlay.visible !== false && !activeRec && (
                  <button
                    type="button"
                    disabled={overlayBusy || recordingBusy}
                    onClick={() => publishVdoLive({ withRecording: true, visible: true })}
                    className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <RecordDotIcon className="w-3.5 h-3.5" /> Transmitir y Grabar
                  </button>
                )}
              </div>
            </div>
          </div>
        </details>
      ) : (
        <div className="flex flex-wrap gap-2.5 items-center justify-between pt-3 border-t border-slate-200/70 dark:border-white/10">
          {!isTextOverVideoMode ? (
            <VisibleSwitch
              checked={draftOverlay.visible !== false}
              onToggle={() => setDraftOverlay((o) => ({ ...o, visible: o.visible === false }))}
            />
          ) : (
            <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
              Se mostrará sobre el video actual
            </span>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              disabled={overlayBusy || !hasAnythingToStop}
              onClick={resetOverlay}
              className="glass-pill px-3 py-2 rounded-xl text-red-600 dark:text-red-400 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              title={hasAnythingToStop ? 'Detener transmisión' : 'No hay transmisión activa'}
            >
              <TrashIcon /> Detener
            </button>
            <button
              type="button"
              disabled={overlayBusy}
              onClick={async () => {
                const safeBg = resolveHexColor(draftOverlay.bgColor, DEFAULT_OVERLAY.bgColor);
                const safeText = resolveHexColor(draftOverlay.textColor, DEFAULT_OVERLAY.textColor);
                const willPublishLive = isTextOverVideoMode || draftOverlay.visible !== false;

                if (draftOverlay.type === 'text') {
                  if (!draftOverlay.text?.trim()) {
                    onNotify?.('Escribe un texto para transmitir', 'error');
                    return;
                  }
                  await dispatchOverlayAction(
                    'publish_text',
                    {
                      text: draftOverlay.text,
                      title: draftOverlay.title || '',
                      bgColor: safeBg,
                      textColor: safeText,
                      position: draftOverlay.position,
                      visible: willPublishLive,
                      displayMode: isTextOverVideoMode ? 'over_video' : 'replace',
                    },
                    isTextOverVideoMode
                      ? 'Texto mostrado sobre el video'
                      : willPublishLive
                        ? 'Comunicado al aire'
                        : 'Comunicado guardado en pausa (oculto)'
                  );
                } else {
                  const targetUrl = draftOverlay.type === 'image' ? imageUrlValue : youtubeUrlValue;
                  if (!targetUrl.trim() || !isSafeMediaUrl(targetUrl)) {
                    onNotify?.(
                      draftOverlay.type === 'youtube'
                        ? 'Ingresa un enlace válido de YouTube'
                        : 'Ingresa una URL válida de imagen',
                      'error'
                    );
                    return;
                  }
                  await dispatchOverlayAction(
                    'publish_media',
                    {
                      type: draftOverlay.type,
                      url: targetUrl,
                      position: draftOverlay.position,
                      fit: draftOverlay.fit,
                      title: draftOverlay.title,
                      text: draftOverlay.type === 'image' ? draftOverlay.text : '',
                      bgColor: safeBg,
                      textColor: safeText,
                      visible: willPublishLive,
                    },
                    willPublishLive ? 'Transmisión actualizada' : 'Guardado en pausa (oculto)'
                  );
                }
              }}
              className="btn-opal-gold px-4 sm:px-5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              <SendIcon /> {isTextOverVideoMode || draftOverlay.visible !== false ? 'Transmitir' : 'Guardar en pausa'}
            </button>
          </div>
        </div>
      )}
    </div>
    );
  };

  return (
    <>
      {/* Ghost edge previews while dragging (all 4 screen edges) */}
      {dragState === 'dragging' &&
        VALID_EDGES.map((gEdge) => {
          const { isVert: gVert, baseClass: gBaseClass, style: gStyle } = getEdgeContainerLayout(gEdge);
          const isNearest = previewEdge === gEdge;
          return (
            <div key={gEdge} className={`${gBaseClass} z-[9985]`} style={gStyle}>
              <div
                className={`rounded-[24px] backdrop-blur-xl transition-all duration-150 flex items-center justify-center ${
                  gVert ? 'w-20 sm:w-24 h-[min(52dvh,320px)] flex-col gap-1.5 px-2 py-4 text-center' : 'w-[min(420px,82vw)] h-14 px-4 gap-2'
                } ${
                  isNearest
                    ? 'pill-gold-soft accent-ring shadow-2xl scale-105'
                    : 'bg-white/35 dark:bg-slate-900/40 border border-dashed border-slate-400/50 dark:border-white/25 text-slate-500 dark:text-slate-300 opacity-75'
                }`}
              >
                <DockEdgeIcon edge={gEdge} className="w-5 h-5 flex-shrink-0" />
                <span className="text-[11px] font-extrabold tracking-wide leading-tight">
                  {isNearest ? (
                    gVert ? (
                      <>
                        Soltar
                        <br />
                        {EDGE_META[gEdge].label}
                      </>
                    ) : (
                      `Soltar • ${EDGE_META[gEdge].label}`
                    )
                  ) : (
                    EDGE_META[gEdge].label
                  )}
                </span>
              </div>
            </div>
          );
        })}

      {/* Floating Repositionable Admin Broadcast Dock */}
      <div
        className={`${baseClass} ${dragState === 'dragging' ? 'z-[9990]' : 'z-[220]'} transition-opacity duration-200 ${renderEnterAnim()}`}
        style={containerPosStyle}
      >
        <div
          ref={dockRef}
          className={`pointer-events-auto glass-shell !bg-white/[0.92] dark:!bg-[#161c27]/[0.92] text-left text-slate-800 dark:text-slate-100 transition-[opacity,box-shadow,border-radius] ${
            dragState === 'dragging' ? 'duration-0 shadow-2xl ring-2 ring-[#C49E2D]/70 select-none' : 'duration-200'
          } ${
            isVerticalRail
              ? 'w-14 sm:w-[62px] rounded-[2rem] py-3 px-1.5 flex flex-col items-center gap-2 max-h-[calc(100dvh-1.5rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] overflow-y-auto no-scrollbar'
              : isVertical
              ? 'w-[min(368px,calc(100vw-1.5rem))] rounded-[24px] p-3.5 sm:p-4 flex flex-col gap-3 max-h-[calc(100dvh-1.5rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))]'
              : 'w-full max-w-screen-lg rounded-[24px] p-4 sm:p-5 space-y-4 max-h-[calc(100dvh-1.5rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] flex flex-col'
          }`}
          style={{
            transform:
              dragState === 'dragging'
                ? `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0) scale(1.02)`
                : undefined,
          }}
        >
          {isVerticalRail && (
            /* Compact vertical rail when minimized on Left/Right edge (mirroring jdriveroweb vertical pill) */
            <div onPointerDown={handleHeaderPointerDown} className="flex flex-col items-center gap-2 w-full">
              <button
                type="button"
                data-dock-grip="true"
                aria-label="Arrastrar barra de transmisión a cualquier borde"
                title="Arrastra para mover de borde"
                className="w-9 h-7 rounded-xl glass-pill flex items-center justify-center text-slate-500 dark:text-slate-300 cursor-grab active:cursor-grabbing hover-accent-icon"
              >
                <GripIcon className="w-4 h-4 rotate-90" />
              </button>

              <button
                type="button"
                onClick={() => setAdminMinimized(false)}
                title="Expandir Panel de Transmisión"
                aria-label="Expandir panel de transmisión"
                className="relative group focus:outline-none"
              >
                <img
                  src="/android-chrome-512x512.png"
                  alt="Logo Radio Hermón"
                  className="w-9 h-9 rounded-full border-2 border-white dark:border-amber-400/50 shadow-sm object-cover group-hover:scale-105 transition-transform"
                />
                {isLiveOnAir && (
                  <span className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-900 animate-pulse" />
                )}
              </button>

              <div className="w-6 h-px bg-slate-200/80 dark:bg-white/10" />

              {adminAuthed &&
                SOURCE_OPTIONS.map((opt) => {
                  const IconComp = opt.icon;
                  const active = (specialTab || draftOverlay.type) === opt.id;
                  const showRecDot = opt.id === 'recordings' && Boolean(activeRec);
                  const showStudioDot = opt.id === 'studio' && studioActive;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      title={`${opt.label} (abrir)`}
                      aria-label={opt.label}
                      onClick={() => {
                        selectSourceType(opt.id);
                        setAdminMinimized(false);
                      }}
                      className={`relative w-10 h-10 rounded-2xl flex items-center justify-center transition-all ${
                        active
                          ? 'btn-opal-gold shadow-sm'
                          : 'glass-pill text-slate-600 dark:text-slate-300 hover:scale-105'
                      }`}
                    >
                      <IconComp />
                      {showRecDot && (
                        <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-red-600 border-2 border-white dark:border-slate-900 animate-pulse" />
                      )}
                      {showStudioDot && (
                        <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-900 animate-pulse" />
                      )}
                    </button>
                  );
                })}

              {adminAuthed && <div className="w-6 h-px bg-slate-200/80 dark:bg-white/10" />}
              {renderBibleButton('w-9 h-9')}

              <button
                type="button"
                onClick={() => selectEdge(edge === 'left' ? 'right' : 'left')}
                title={`Cambiar a ${edge === 'left' ? 'Derecha' : 'Izquierda'}`}
                aria-label={`Mover al borde ${edge === 'left' ? 'derecho' : 'izquierdo'}`}
                className="w-9 h-9 rounded-xl glass-pill flex items-center justify-center text-slate-600 dark:text-slate-200 hover-accent-icon"
              >
                <DockEdgeIcon edge={edge === 'left' ? 'right' : 'left'} className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setAdminMinimized(false)}
                className="w-9 h-9 rounded-xl glass-pill flex items-center justify-center text-slate-600 dark:text-slate-200"
                aria-label="Expandir"
                title="Expandir"
              >
                <span className={edge === 'left' ? '-rotate-90' : 'rotate-90'}>
                  <ChevronDownIcon />
                </span>
              </button>

              <button
                type="button"
                onClick={closeAdminDock}
                className="w-9 h-9 rounded-xl glass-pill flex items-center justify-center text-slate-600 dark:text-slate-200"
                aria-label="Cerrar"
                title="Cerrar"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Full Dock Header + Scrollable Content (always mounted in a stable tree so VDO.ninja camera iframe never reloads) */}
          <div className={isVerticalRail ? 'hidden' : 'contents'}>
            <div
              onPointerDown={handleHeaderPointerDown}
              className="flex-shrink-0 pb-3 border-b border-slate-200/70 dark:border-white/10 cursor-grab active:cursor-grabbing touch-none select-none flex flex-wrap justify-between items-center gap-2.5"
            >
              <div className="order-1 flex items-center gap-2 min-w-0 flex-1 flex-wrap">
                <button
                  type="button"
                  data-dock-grip="true"
                  aria-label="Arrastrar panel de transmisión a otro borde"
                  title="Arrastra para mover a arriba, abajo, izquierda o derecha (o mantén presionada la cabecera)"
                  className="w-7 h-7 rounded-xl glass-pill flex items-center justify-center text-slate-500 dark:text-slate-300 cursor-grab active:cursor-grabbing hover-accent-icon flex-shrink-0"
                >
                  <GripIcon className="w-4 h-4" />
                </button>

                <img
                  src="/android-chrome-512x512.png"
                  alt="Logo Radio Hermón"
                  className="w-8 h-8 rounded-full border border-white dark:border-amber-400/40 shadow-sm object-cover flex-shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-800 dark:text-white leading-tight truncate">
                    Panel de Transmisión{' '}
                    <span className="text-xs font-semibold text-slate-400 ml-0.5">v{pkgVersion}</span>
                  </h3>
                </div>

                {isLiveOnAir && (
                  <span className="badge-emerald-live px-2.5 py-0.5 rounded-full text-xs font-bold flex items-center gap-1.5 flex-shrink-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    Al Aire
                  </span>
                )}
              </div>

              <div className={isVertical ? 'order-3 w-full' : 'order-3 w-full sm:order-2 sm:w-auto'}>
                <EdgeDockSwitcher edge={edge} onSelectEdge={selectEdge} isVertical={isVertical} />
              </div>

              <div
                className={`flex gap-1.5 items-center flex-shrink-0 ${
                  isVertical ? 'order-2' : 'order-2 sm:order-3'
                }`}
              >
                {renderBibleButton('w-8 h-8')}
                <button
                  type="button"
                  onClick={() => setAdminMinimized(!adminMinimized)}
                  className="w-8 h-8 rounded-xl glass-pill flex justify-center items-center text-slate-600 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-400"
                  aria-label={adminMinimized ? 'Expandir' : 'Minimizar'}
                  title={adminMinimized ? 'Expandir' : 'Minimizar'}
                >
                  {adminMinimized ? <ChevronDownIcon /> : <span className="block w-3.5 h-0.5 bg-current rounded-full" />}
                </button>
                <button
                  type="button"
                  onClick={closeAdminDock}
                  className="w-8 h-8 rounded-xl glass-pill flex justify-center items-center text-slate-600 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-400"
                  aria-label="Cerrar"
                  title="Cerrar"
                >
                  <CloseIcon className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className={adminMinimized ? 'hidden' : 'flex-1 min-h-0 overflow-y-auto px-2 pt-1 pb-3 space-y-4'}>
              {!adminAuthed ? (
                <form
                  onSubmit={(e) => adminLogin(e, honeypotRef.current?.value || honeypot)}
                  className={`flex flex-col gap-3 ${!isVertical ? 'sm:flex-row sm:items-end' : ''}`}
                >
                  {/* Offscreen anti-bot honeypot field (ignored by assistive tech & password managers) */}
                  <div
                    aria-hidden="true"
                    className="fixed -left-[9999px] -top-[9999px] w-px h-px overflow-hidden opacity-0 pointer-events-none"
                  >
                    <label htmlFor="hp_website">Sitio web</label>
                    <input
                      ref={honeypotRef}
                      id="hp_website"
                      name="hp_website"
                      type="text"
                      value={honeypot}
                      onChange={(e) => setHoneypot(e.target.value)}
                      tabIndex={-1}
                      autoComplete="off"
                      data-lpignore="true"
                      data-1p-ignore="true"
                      data-bwignore="true"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Usuario administrador
                    </label>
                    <input
                      name="username"
                      type="text"
                      autoComplete="username"
                      value={adminUserInput}
                      onChange={(e) => setAdminUserInput(e.target.value)}
                      className="mt-1 px-3.5 py-2.5 w-full glass-inner rounded-xl text-sm text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                      placeholder="Ingrese usuario"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Contraseña
                    </label>
                    <input
                      name="password"
                      type="password"
                      autoComplete="current-password"
                      value={adminPassInput}
                      onChange={(e) => setAdminPassInput(e.target.value)}
                      className="mt-1 px-3.5 py-2.5 w-full glass-inner rounded-xl text-sm text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                      placeholder="Ingrese contraseña"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={adminLoggingIn}
                    className={`btn-opal-gold px-6 py-2.5 rounded-xl text-sm font-bold flex-shrink-0 focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-60 ${
                      isVertical ? 'w-full' : ''
                    }`}
                  >
                    {adminLoggingIn ? 'Verificando…' : 'Entrar'}
                  </button>
                </form>
              ) : (
                renderDockContent()
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default AdminBroadcastDock;

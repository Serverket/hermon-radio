/* eslint-disable react/prop-types */
import { useState, useEffect, useMemo } from 'react';
import {
  CloseIcon,
  DownloadIcon,
  TrashIcon,
  StopIcon,
  RecordDotIcon,
  VideoCamIcon,
  ArchiveIcon,
  TagIcon,
  CheckIcon,
  TextIcon,
} from './Icons';

function formatBytes(bytes = 0) {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDuration(sec = 0) {
  const total = Math.max(0, Math.round(Number(sec || 0)));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function formatCaracasDateTime(iso) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('es-VE', {
      timeZone: 'America/Caracas',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function useElapsedSeconds(startedAt, enabled) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!enabled || !startedAt) {
      setElapsed(0);
      return undefined;
    }
    const startMs = new Date(startedAt).getTime();
    const tick = () => setElapsed(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [startedAt, enabled]);
  return elapsed;
}

/**
 * Internal Admin-only Recordings Library modal.
 * NOTE: Intentionally private (admin only) and without an embedded media player for now;
 * focused on recording control, schedule-aware metadata, tagging, editing, download, and disk management.
 */
export default function RecordingsLibraryModal({
  isOpen,
  onClose,
  snapshot,
  busy = false,
  programs = [],
  currentProgramName = '',
  onStartRecording,
  onStopRecording,
  onUpdateRecording,
  onDeleteRecording,
  onDownloadRecording,
  onRefresh,
}) {
  const [search, setSearch] = useState('');
  const [programFilter, setProgramFilter] = useState('all');
  const [tagFilter, setTagFilter] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({ title: '', programId: '', conductor: '', notes: '', tags: [], tagDraft: '' });
  const [savingId, setSavingId] = useState('');
  const [downloadingId, setDownloadingId] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [deletingId, setDeletingId] = useState('');

  const active = snapshot?.active || null;
  const recordings = useMemo(() => snapshot?.recordings || [], [snapshot]);
  const storage = snapshot?.storage || { usedBytes: 0, quotaGb: 40, percentUsed: 0, fileCount: 0 };

  const elapsedSec = useElapsedSeconds(active?.startedAt, active?.status === 'recording');

  useEffect(() => {
    if (!isOpen) return undefined;
    onRefresh?.();
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose, onRefresh]);

  const allTags = useMemo(() => {
    const map = new Map();
    for (const r of recordings) {
      for (const t of r.tags || []) {
        const key = t.toLowerCase();
        if (!map.has(key)) map.set(key, t);
      }
    }
    return Array.from(map.values()).slice(0, 20);
  }, [recordings]);

  const filteredRecordings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recordings.filter((r) => {
      if (programFilter !== 'all') {
        if (programFilter === '__special__' && r.programId) return false;
        if (programFilter !== '__special__' && r.programId !== programFilter) return false;
      }
      if (tagFilter && !(r.tags || []).some((t) => t.toLowerCase() === tagFilter.toLowerCase())) {
        return false;
      }
      if (!q) return true;
      const haystack = [r.title, r.programName, r.conductor, r.notes, ...(r.tags || [])].join(' ').toLowerCase();
      return haystack.includes(q);
    });
  }, [recordings, search, programFilter, tagFilter]);

  if (!isOpen) return null;

  const beginEdit = (rec) => {
    setEditingId(rec.id);
    setConfirmDeleteId('');
    setEditForm({
      title: rec.title || '',
      programId: rec.programId || '',
      conductor: rec.conductor || '',
      notes: rec.notes || '',
      tags: Array.isArray(rec.tags) ? [...rec.tags] : [],
      tagDraft: '',
    });
  };

  const addDraftTag = () => {
    const raw = editForm.tagDraft.trim();
    if (!raw) return;
    const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
    setEditForm((prev) => {
      const next = [...prev.tags];
      for (const p of parts) {
        if (!next.some((t) => t.toLowerCase() === p.toLowerCase()) && next.length < 15) {
          next.push(p.slice(0, 40));
        }
      }
      return { ...prev, tags: next, tagDraft: '' };
    });
  };

  const removeTag = (tag) => {
    setEditForm((prev) => ({
      ...prev,
      tags: prev.tags.filter((t) => t !== tag),
    }));
  };

  const saveEdit = async (id) => {
    if (!editForm.title.trim()) return;
    const pendingTags = editForm.tagDraft.trim()
      ? [...editForm.tags, ...editForm.tagDraft.split(',').map((s) => s.trim()).filter(Boolean)]
      : editForm.tags;
    setSavingId(id);
    try {
      const ok = await onUpdateRecording?.(id, {
        title: editForm.title.trim(),
        programId: editForm.programId,
        conductor: editForm.conductor.trim(),
        notes: editForm.notes.trim(),
        tags: pendingTags,
      });
      if (ok) setEditingId(null);
    } finally {
      setSavingId('');
    }
  };

  const handleDownload = async (rec) => {
    setDownloadingId(rec.id);
    try {
      await onDownloadRecording?.(rec);
    } finally {
      setDownloadingId('');
    }
  };

  const handleDelete = async (id) => {
    setDeletingId(id);
    try {
      await onDeleteRecording?.(id);
      setConfirmDeleteId('');
      if (editingId === id) setEditingId(null);
    } finally {
      setDeletingId('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[240] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Biblioteca interna de grabaciones"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="glass-shell w-full max-w-4xl max-h-[90vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200/70 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl btn-opal-gold flex items-center justify-center flex-shrink-0">
              <ArchiveIcon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-800 dark:text-white leading-tight truncate">
                Biblioteca de Grabaciones
              </h2>
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Archivo interno (solo administradores) · {recordings.length} {recordings.length === 1 ? 'grabación' : 'grabaciones'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Storage Meter */}
            <div className="hidden sm:flex flex-col items-end min-w-[140px]">
              <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                {formatBytes(storage.usedBytes)} / {storage.quotaGb} GB
              </div>
              <div className="w-36 h-1.5 rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden mt-1">
                <div
                  className={`h-full rounded-full transition-all ${
                    storage.percentUsed >= 85 ? 'bg-red-500' : storage.percentUsed >= 65 ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.max(2, storage.percentUsed)}%` }}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl glass-pill flex items-center justify-center text-slate-600 dark:text-slate-200"
              aria-label="Cerrar biblioteca"
            >
              <CloseIcon className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Recording Status / Action Banner */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200/70 dark:border-white/10 bg-white/40 dark:bg-white/[0.03]">
          {active ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="relative flex h-3.5 w-3.5 flex-shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75" />
                  <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-red-600" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-red-600 dark:text-red-400">
                      {active.status === 'processing' ? 'Guardando archivo...' : `Grabando · ${formatDuration(elapsedSec)}`}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      active.hasVideo
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                    }`}>
                      {active.hasVideo ? 'Video + Audio' : 'Solo Audio (Icecast)'}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-800 dark:text-white truncate mt-0.5">
                    {active.title}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={busy || active.status === 'processing'}
                onClick={onStopRecording}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold flex items-center gap-2 shadow-md disabled:opacity-50"
              >
                <StopIcon className="w-3.5 h-3.5" />
                {active.status === 'processing' ? 'Empaquetando…' : 'Detener y Guardar'}
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Programa detectado ahora:{' '}
                  <span className="text-amber-700 dark:text-amber-300">
                    {currentProgramName || 'Transmisión Especial'}
                  </span>
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Captura audio de consola (SonicPanel) + video VDO.ninja automáticamente si hay cámara activa.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => onStartRecording?.()}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-md disabled:opacity-50"
              >
                <RecordDotIcon className="w-3.5 h-3.5" />
                Grabar ahora
              </button>
            </div>
          )}
        </div>

        {/* Search & Filters */}
        <div className="px-4 sm:px-6 py-3 border-b border-slate-200/70 dark:border-white/10 space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por título, programa, conductor, notas o etiqueta..."
              className="flex-1 glass-inner px-3.5 py-2 rounded-xl text-xs sm:text-sm text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
            <select
              value={programFilter}
              onChange={(e) => setProgramFilter(e.target.value)}
              aria-label="Filtrar por programa"
              className="glass-inner px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 bg-transparent focus:outline-none focus:ring-2 focus:ring-amber-400"
            >
              <option value="all">Todos los programas</option>
              <option value="__special__">Transmisiones Especiales</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {allTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1 flex items-center gap-1">
                <TagIcon className="w-3 h-3" /> Etiquetas:
              </span>
              {tagFilter && (
                <button
                  type="button"
                  onClick={() => setTagFilter('')}
                  className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-200 dark:bg-white/15 text-slate-700 dark:text-slate-200"
                >
                  Todas ✕
                </button>
              )}
              {allTags.map((tag) => {
                const selected = tagFilter.toLowerCase() === tag.toLowerCase();
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setTagFilter(selected ? '' : tag)}
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold transition-all ${
                      selected
                        ? 'btn-opal-gold'
                        : 'glass-pill text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
                    }`}
                  >
                    #{tag}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Recordings List */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 space-y-3">
          {filteredRecordings.length === 0 ? (
            <div className="glass-inner rounded-2xl p-8 text-center space-y-2">
              <ArchiveIcon className="w-8 h-8 mx-auto text-slate-400" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                {recordings.length === 0
                  ? 'Todavía no hay grabaciones guardadas'
                  : 'No hay grabaciones que coincidan con tu búsqueda'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Pulsa «Grabar ahora» para guardar audio y video comprimidos directo en el servidor.
              </p>
            </div>
          ) : (
            filteredRecordings.map((rec) => {
              const isEditing = editingId === rec.id;
              const isReady = rec.status === 'ready';
              const isLiveRec = rec.status === 'recording' || rec.status === 'processing';

              return (
                <div
                  key={rec.id}
                  className="glass-inner rounded-2xl p-3.5 sm:p-4 space-y-3 border border-slate-200/60 dark:border-white/10"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start gap-3">
                    {/* Cover Thumbnail */}
                    <div className="w-14 h-14 rounded-xl overflow-hidden bg-slate-200/70 dark:bg-white/10 flex-shrink-0 hidden sm:flex items-center justify-center border border-white/40 dark:border-white/10">
                      {rec.programImage ? (
                        <img src={rec.programImage} alt={rec.programName || rec.title} className="w-full h-full object-cover" />
                      ) : (
                        <img src="/android-chrome-192x192.png" alt="Radio Hermón" className="w-10 h-10 rounded-full object-cover opacity-80" />
                      )}
                    </div>

                    {/* Metadata */}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {rec.status === 'recording' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-red-600 text-white animate-pulse">
                            GRABANDO
                          </span>
                        )}
                        {rec.status === 'processing' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500 text-white">
                            PROCESANDO
                          </span>
                        )}
                        {rec.status === 'failed' && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-red-500/20 text-red-600 dark:text-red-400">
                            ERROR
                          </span>
                        )}
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          rec.hasVideo
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        }`}>
                          {rec.hasVideo && <VideoCamIcon className="w-3 h-3" />}
                          {rec.hasVideo ? 'MP4 · Video + Audio' : 'M4A · Solo Audio'}
                        </span>
                        {rec.programName && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold pill-gold-soft">
                            {rec.programName}
                          </span>
                        )}
                      </div>

                      <h3 className="text-sm sm:text-base font-extrabold text-slate-800 dark:text-white leading-snug break-words">
                        {rec.title}
                      </h3>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        <span>{formatCaracasDateTime(rec.startedAt)}</span>
                        {rec.durationSec > 0 && <span>⏱ {formatDuration(rec.durationSec)}</span>}
                        {rec.sizeBytes > 0 && <span>💾 {formatBytes(rec.sizeBytes)}</span>}
                        {rec.conductor && <span>🎙 {rec.conductor}</span>}
                      </div>

                      {rec.notes && !isEditing && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line pt-0.5">
                          {rec.notes}
                        </p>
                      )}

                      {rec.errorMessage && (
                        <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                          {rec.errorMessage}
                        </p>
                      )}

                      {(rec.tags || []).length > 0 && !isEditing && (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {rec.tags.map((t) => (
                            <span
                              key={t}
                              className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200/70 dark:bg-white/10 text-slate-600 dark:text-slate-300"
                            >
                              #{t}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap sm:flex-col items-stretch sm:items-end gap-1.5 flex-shrink-0">
                      {isReady && (
                        <button
                          type="button"
                          disabled={downloadingId === rec.id}
                          onClick={() => handleDownload(rec)}
                          className="btn-opal-gold px-3 py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                          <DownloadIcon className="w-3.5 h-3.5" />
                          {downloadingId === rec.id ? 'Preparando…' : 'Descargar'}
                        </button>
                      )}

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => (isEditing ? setEditingId(null) : beginEdit(rec))}
                          className="glass-pill px-2.5 py-1.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1"
                        >
                          <TextIcon className="w-3.5 h-3.5" />
                          {isEditing ? 'Cancelar' : 'Editar'}
                        </button>

                        {!isLiveRec && (
                          confirmDeleteId === rec.id ? (
                            <button
                              type="button"
                              disabled={deletingId === rec.id}
                              onClick={() => handleDelete(rec.id)}
                              className="px-2.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold disabled:opacity-50"
                            >
                              {deletingId === rec.id ? 'Borrando…' : 'Confirmar'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(rec.id)}
                              className="glass-pill p-1.5 rounded-xl text-red-600 dark:text-red-400 hover:bg-red-500/10"
                              title="Eliminar grabación"
                              aria-label="Eliminar grabación"
                            >
                              <TrashIcon className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Inline Metadata & Tag Editor */}
                  {isEditing && (
                    <div className="pt-3 border-t border-slate-200/70 dark:border-white/10 space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                            Título de la grabación
                          </label>
                          <input
                            type="text"
                            value={editForm.title}
                            onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
                            className="w-full glass-inner px-3 py-2 rounded-xl text-xs text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                            Programa asociado
                          </label>
                          <select
                            value={editForm.programId}
                            onChange={(e) => setEditForm((f) => ({ ...f, programId: e.target.value }))}
                            className="w-full glass-inner px-3 py-2 rounded-xl text-xs text-slate-800 dark:text-white bg-transparent focus:outline-none focus:ring-2 focus:ring-amber-400"
                          >
                            <option value="">Transmisión Especial (sin programa)</option>
                            {programs.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                            Conductor / Predicador
                          </label>
                          <input
                            type="text"
                            value={editForm.conductor}
                            onChange={(e) => setEditForm((f) => ({ ...f, conductor: e.target.value }))}
                            placeholder="Ej. Pastor Nelgar Rondón"
                            className="w-full glass-inner px-3 py-2 rounded-xl text-xs text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                            Agregar etiquetas (Enter o coma)
                          </label>
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={editForm.tagDraft}
                              onChange={(e) => setEditForm((f) => ({ ...f, tagDraft: e.target.value }))}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ',') {
                                  e.preventDefault();
                                  addDraftTag();
                                }
                              }}
                              placeholder="sermón, jóvenes, entrevista..."
                              className="flex-1 glass-inner px-3 py-2 rounded-xl text-xs text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                            />
                            <button
                              type="button"
                              onClick={addDraftTag}
                              className="glass-pill px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>

                      {editForm.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {editForm.tags.map((tag) => (
                            <span
                              key={tag}
                              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold pill-gold-soft"
                            >
                              #{tag}
                              <button
                                type="button"
                                onClick={() => removeTag(tag)}
                                className="hover:text-red-500 font-extrabold ml-0.5"
                                aria-label={`Quitar etiqueta ${tag}`}
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}

                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                          Notas / Descripción
                        </label>
                        <textarea
                          rows={2}
                          value={editForm.notes}
                          onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))}
                          placeholder="Tema tratado, citas bíblicas, invitados..."
                          className="w-full glass-inner px-3 py-2 rounded-xl text-xs text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400 resize-none"
                        />
                      </div>

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="glass-pill px-3 py-1.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={savingId === rec.id || !editForm.title.trim()}
                          onClick={() => saveEdit(rec.id)}
                          className="btn-opal-gold px-4 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <CheckIcon className="w-3.5 h-3.5" />
                          {savingId === rec.id ? 'Guardando…' : 'Guardar cambios'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

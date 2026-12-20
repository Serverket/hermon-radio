/* eslint-disable react/prop-types */
import { useState, useEffect, useMemo } from 'react';
import {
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

/**
 * Internal Admin-only Recordings Library tab rendered directly inside AdminBroadcastDock.
 * NOTE: Intentionally private (admin only) and without an embedded media player for now;
 * focused on schedule-aware recording, search/filtering, tagging, editing, download, and disk quota.
 */
export default function RecordingsLibraryTab({
  snapshot,
  busy = false,
  recElapsedSec = 0,
  programs = [],
  currentProgramName = '',
  defaultStreamId = 'radiohermon_live',
  isVertical = false,
  sermonTranscript = null,
  sermonTranscriptBusy = false,
  onStartRecording,
  onStopRecording,
  onStartSermonTranscript,
  onStopSermonTranscript,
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

  useEffect(() => {
    onRefresh?.();
  }, [onRefresh]);

  const allTags = useMemo(() => {
    const map = new Map();
    for (const r of recordings) {
      for (const t of r.tags || []) {
        const key = t.toLowerCase();
        if (!map.has(key)) map.set(key, t);
      }
    }
    return Array.from(map.values()).slice(0, 16);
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
    <div className="space-y-3">
      {/* Compact Header: Action + Schedule Awareness + Storage Quota */}
      <div className="glass-inner rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1 space-y-0.5">
          {active ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="relative flex h-2.5 w-2.5 flex-shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-600" />
              </span>
              <span className="text-xs font-extrabold text-red-600 dark:text-red-400">
                {active.status === 'processing' ? 'Empaquetando…' : `Grabando · ${formatDuration(recElapsedSec)}`}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/70 dark:bg-white/10 text-slate-700 dark:text-slate-200">
                {active.hasVideo ? 'Video + Audio' : 'Solo Audio'}
              </span>
            </div>
          ) : (
            <p className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
              Ahora:{' '}
              <span className="text-amber-700 dark:text-amber-300">
                {currentProgramName || 'Transmisión Especial'}
              </span>
            </p>
          )}
          <div className="flex items-center gap-2 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
            <span>Archivo interno · {formatBytes(storage.usedBytes)} / {storage.quotaGb} GB</span>
            <span className="w-16 h-1.5 rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden inline-block align-middle">
              <span
                className={`block h-full rounded-full ${
                  storage.percentUsed >= 85 ? 'bg-red-500' : storage.percentUsed >= 65 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.max(3, storage.percentUsed)}%` }}
              />
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {sermonTranscript?.configured && (
            sermonTranscript.active ? (
              <button
                type="button"
                disabled={sermonTranscriptBusy || sermonTranscript.active.status === 'summarizing'}
                onClick={onStopSermonTranscript}
                className="px-3 py-1.5 rounded-xl glass-pill text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-50"
                title="Detener transcripción en vivo del Sermón Pastoral y generar resumen"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                {sermonTranscript.active.status === 'summarizing' ? 'Resumiendo…' : 'Detener texto'}
              </button>
            ) : (
              <button
                type="button"
                disabled={sermonTranscriptBusy}
                onClick={onStartSermonTranscript}
                className="px-3 py-1.5 rounded-xl glass-pill text-slate-700 dark:text-slate-200 text-xs font-extrabold flex items-center gap-1.5 disabled:opacity-50"
                title="Iniciar transcripción en vivo para oyentes (automática domingos 11:00-12:00)"
              >
                <TextIcon className="w-3.5 h-3.5" />
                Transcribir
              </button>
            )
          )}

          {active ? (
            <button
              type="button"
              disabled={busy || active.status === 'processing'}
              onClick={onStopRecording}
              className="px-3.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
            >
              <StopIcon className="w-3 h-3" />
              Detener y Guardar
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => onStartRecording?.({ streamId: defaultStreamId })}
              className="px-3.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm disabled:opacity-50"
              title="Grabar el programa en curso (audio Icecast + video si hay cámara activa)"
            >
              <RecordDotIcon className="w-3 h-3" />
              Grabar programa
            </button>
          )}
        </div>
      </div>

      {/* Search & Filters */}
      {recordings.length > 0 && (
        <div className="space-y-2">
          <div className={`flex gap-2 ${isVertical ? 'flex-col' : 'flex-col sm:flex-row'}`}>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar título, programa, conductor o etiqueta..."
              className="flex-1 glass-inner px-3 py-1.5 rounded-xl text-xs text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
            <select
              value={programFilter}
              onChange={(e) => setProgramFilter(e.target.value)}
              aria-label="Filtrar por programa"
              className="glass-inner px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 bg-transparent focus:outline-none focus:ring-2 focus:ring-amber-400"
            >
              <option value="all">Todos ({recordings.length})</option>
              <option value="__special__">Especiales</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {allTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              <TagIcon className="w-3 h-3 text-slate-400 mr-0.5" />
              {tagFilter && (
                <button
                  type="button"
                  onClick={() => setTagFilter('')}
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 dark:bg-white/15 text-slate-700 dark:text-slate-200"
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
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-all ${
                      selected
                        ? 'btn-opal-gold'
                        : 'glass-pill text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    #{tag}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Recordings List */}
      <div className="space-y-2.5 max-h-80 overflow-y-auto pr-0.5">
        {filteredRecordings.length === 0 ? (
          <div className="glass-inner rounded-2xl p-6 text-center space-y-1.5">
            <ArchiveIcon className="w-6 h-6 mx-auto text-slate-400" />
            <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
              {recordings.length === 0
                ? 'Aún no hay grabaciones guardadas'
                : 'Sin resultados para ese filtro'}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Usa «Transmitir y Grabar» en la pestaña En Vivo o «Grabar programa» arriba.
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
                className="glass-inner rounded-2xl p-3 space-y-2.5 border border-slate-200/60 dark:border-white/10"
              >
                <div className={`flex gap-2.5 ${isVertical ? 'flex-col' : 'flex-col sm:flex-row sm:items-start'}`}>
                  {/* Metadata */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1">
                      {rec.status === 'recording' && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-red-600 text-white animate-pulse">
                          GRABANDO
                        </span>
                      )}
                      {rec.status === 'processing' && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500 text-white">
                          PROCESANDO
                        </span>
                      )}
                      {rec.status === 'failed' && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-red-500/20 text-red-600 dark:text-red-400">
                          ERROR
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                          rec.hasVideo
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        }`}
                      >
                        {rec.hasVideo && <VideoCamIcon className="w-3 h-3" />}
                        {rec.hasVideo ? 'MP4 · Video+Audio' : 'M4A · Audio'}
                      </span>
                      {rec.programName && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold pill-gold-soft truncate max-w-[160px]">
                          {rec.programName}
                        </span>
                      )}
                    </div>

                    <h4 className="text-xs sm:text-sm font-extrabold text-slate-800 dark:text-white leading-snug break-words">
                      {rec.title}
                    </h4>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      <span>{formatCaracasDateTime(rec.startedAt)}</span>
                      {rec.durationSec > 0 && <span>⏱ {formatDuration(rec.durationSec)}</span>}
                      {rec.sizeBytes > 0 && <span>💾 {formatBytes(rec.sizeBytes)}</span>}
                      {rec.conductor && <span>🎙 {rec.conductor}</span>}
                    </div>

                    {rec.notes && !isEditing && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 whitespace-pre-line">
                        {rec.notes}
                      </p>
                    )}

                    {rec.errorMessage && (
                      <p className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                        {rec.errorMessage}
                      </p>
                    )}

                    {(rec.tags || []).length > 0 && !isEditing && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {rec.tags.map((t) => (
                          <span
                            key={t}
                            className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-200/70 dark:bg-white/10 text-slate-600 dark:text-slate-300"
                          >
                            #{t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Row Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 flex-shrink-0">
                    {isReady && (
                      <button
                        type="button"
                        disabled={downloadingId === rec.id}
                        onClick={() => handleDownload(rec)}
                        className="btn-opal-gold px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 disabled:opacity-50"
                      >
                        <DownloadIcon className="w-3.5 h-3.5" />
                        {downloadingId === rec.id ? '…' : 'Descargar'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => (isEditing ? setEditingId(null) : beginEdit(rec))}
                      className="glass-pill px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1"
                    >
                      <TextIcon className="w-3 h-3" />
                      {isEditing ? 'Cerrar' : 'Editar'}
                    </button>

                    {!isLiveRec && (
                      confirmDeleteId === rec.id ? (
                        <button
                          type="button"
                          disabled={deletingId === rec.id}
                          onClick={() => handleDelete(rec.id)}
                          className="px-2.5 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-[11px] font-extrabold disabled:opacity-50"
                        >
                          {deletingId === rec.id ? '…' : 'Confirmar'}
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

                {/* Inline Metadata & Tag Editor */}
                {isEditing && (
                  <div className="pt-2.5 border-t border-slate-200/70 dark:border-white/10 space-y-2">
                    <div className={`grid grid-cols-1 gap-2 ${!isVertical ? 'sm:grid-cols-2' : ''}`}>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">
                          Título
                        </label>
                        <input
                          type="text"
                          value={editForm.title}
                          onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
                          className="w-full glass-inner px-2.5 py-1.5 rounded-xl text-xs text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">
                          Programa
                        </label>
                        <select
                          value={editForm.programId}
                          onChange={(e) => setEditForm((f) => ({ ...f, programId: e.target.value }))}
                          className="w-full glass-inner px-2.5 py-1.5 rounded-xl text-xs text-slate-800 dark:text-white bg-transparent focus:outline-none focus:ring-2 focus:ring-amber-400"
                        >
                          <option value="">Transmisión Especial</option>
                          {programs.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className={`grid grid-cols-1 gap-2 ${!isVertical ? 'sm:grid-cols-2' : ''}`}>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">
                          Conductor / Predicador
                        </label>
                        <input
                          type="text"
                          value={editForm.conductor}
                          onChange={(e) => setEditForm((f) => ({ ...f, conductor: e.target.value }))}
                          placeholder="Ej. Pastor Nelgar Rondón"
                          className="w-full glass-inner px-2.5 py-1.5 rounded-xl text-xs text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">
                          Etiquetas (Enter o coma)
                        </label>
                        <div className="flex gap-1">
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
                            placeholder="sermón, especial..."
                            className="flex-1 min-w-0 glass-inner px-2.5 py-1.5 rounded-xl text-xs text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
                          />
                          <button
                            type="button"
                            onClick={addDraftTag}
                            className="glass-pill px-2.5 py-1 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>

                    {editForm.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {editForm.tags.map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold pill-gold-soft"
                          >
                            #{tag}
                            <button
                              type="button"
                              onClick={() => removeTag(tag)}
                              className="hover:text-red-500 font-extrabold"
                              aria-label={`Quitar etiqueta ${tag}`}
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}

                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">
                        Notas
                      </label>
                      <textarea
                        rows={2}
                        value={editForm.notes}
                        onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))}
                        placeholder="Tema, citas bíblicas, invitados..."
                        className="w-full glass-inner px-2.5 py-1.5 rounded-xl text-xs text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400 resize-none"
                      />
                    </div>

                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="glass-pill px-2.5 py-1 rounded-xl text-[11px] font-bold text-slate-600 dark:text-slate-300"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={savingId === rec.id || !editForm.title.trim()}
                        onClick={() => saveEdit(rec.id)}
                        className="btn-opal-gold px-3 py-1 rounded-xl text-[11px] font-extrabold flex items-center gap-1 disabled:opacity-50"
                      >
                        <CheckIcon className="w-3 h-3" />
                        {savingId === rec.id ? 'Guardando…' : 'Guardar'}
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
  );
}

import { useCallback, useEffect, useMemo, useState } from 'react';

const CACHE_KEY = 'hermon-radio-programas-v1';
const POLL_INTERVAL_MS = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;

export function flattenProgramSchedule(document) {
  if (!document?.programs) return [];
  return document.programs
    .filter((program) => program.active !== false)
    .flatMap((program) =>
      (program.slots || []).map((slot) => ({
        day: slot.day,
        time: slot.time,
        duration: slot.duration,
        image: program.image,
        images: program.images?.length ? program.images : undefined,
        name: program.name,
        header: program.header,
        footer: program.description,
        whatsapp: program.whatsapp || undefined,
        ads: program.ads?.length ? program.ads : undefined,
        programId: program.id,
        startDate: program.startDate,
        endDate: program.endDate,
      }))
    );
}

function readCachedDocument() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCachedDocument(document) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(document));
  } catch {
    // Storage can be unavailable in private browsing; live data still works.
  }
}

async function fetchJson(url) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    window.clearTimeout(timer);
  }
}

export default function useProgramSchedule(baseUrl, fallbackSchedule) {
  const cached = useMemo(() => readCachedDocument(), []);
  const [state, setState] = useState(() => ({
    document: cached,
    schedule: cached ? flattenProgramSchedule(cached) : fallbackSchedule,
    source: cached ? 'cache' : 'fallback',
  }));

  const applyDocument = useCallback((document, source = 'network') => {
    if (!document?.programs) return;
    writeCachedDocument(document);
    const schedule = flattenProgramSchedule(document);
    setState((prev) => {
      if (prev.document?.updatedAt === document.updatedAt && prev.schedule.length === schedule.length) return prev;
      return { document, schedule, source };
    });
  }, []);

  useEffect(() => {
    if (!baseUrl) return undefined;
    const clean = baseUrl.replace(/\/$/, '');
    let active = true;
    let eventSource = null;

    const load = () => fetchJson(`${clean}/programas`)
      .then((document) => { if (active) applyDocument(document, 'network'); })
      .catch(() => { /* cached/fallback schedule remains active */ });

    load();
    const interval = window.setInterval(load, POLL_INTERVAL_MS);

    if ('EventSource' in window) {
      eventSource = new EventSource(`${clean}/programas/stream`);
      eventSource.onmessage = (event) => {
        try {
          if (active) applyDocument(JSON.parse(event.data), 'live');
        } catch {
          // Ignore malformed events.
        }
      };
    }

    return () => {
      active = false;
      window.clearInterval(interval);
      eventSource?.close();
    };
  }, [baseUrl, applyDocument]);

  return { ...state, applyDocument };
}

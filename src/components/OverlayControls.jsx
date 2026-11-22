/* eslint-disable react/prop-types */
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FullscreenModeIcon, InlineModeIcon } from './Icons';
import { DEFAULT_OVERLAY, resolveHexColor } from '../utils/overlayDefaults';

export const InfoTip = ({ text }) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const anchorRef = useRef(null);

  const show = () => {
    if (!anchorRef.current) return;
    const r = anchorRef.current.getBoundingClientRect();
    const vw = window.innerWidth || 400;
    const edgePad = Math.min(142, vw / 2);
    const safeLeft = Math.max(edgePad, Math.min(vw - edgePad, r.left + r.width / 2));
    setPos({ top: r.bottom + 8, left: safeLeft });
    setOpen(true);
  };
  const hide = () => setOpen(false);

  useEffect(() => {
    if (!open) return undefined;
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [open]);

  return (
    <>
      <span
        ref={anchorRef}
        className="inline-block relative ml-1.5 align-middle cursor-help"
        aria-label={text}
        tabIndex={0}
        onMouseEnter={show}
        onFocus={show}
        onMouseLeave={hide}
        onBlur={hide}
      >
        <span className="h-4 w-4 flex items-center justify-center rounded-full pill-gold-soft text-[10px] font-extrabold leading-none select-none focus:outline-none">
          ?
        </span>
      </span>
      {open &&
        createPortal(
          <div
            role="tooltip"
            className="fixed z-[9999] max-w-[min(260px,calc(100vw-24px))] whitespace-normal text-center rounded-xl bg-slate-900/95 text-white text-xs px-3 py-1.5 shadow-xl pointer-events-none border border-white/15 backdrop-blur-md"
            style={{ top: `${pos.top}px`, left: `${pos.left}px`, transform: 'translateX(-50%)' }}
          >
            {text}
          </div>,
          document.body
        )}
    </>
  );
};

export const OverlayPositionControls = ({ value, onChange, isVertical = false }) => (
  <div
    role="group"
    aria-label="Presentación"
    className={`glass-inner p-1 rounded-2xl ${isVertical ? 'grid grid-cols-2 gap-1' : 'inline-flex items-center gap-1'}`}
  >
    {[
      { position: 'inline', label: 'Integrado', Icon: InlineModeIcon },
      { position: 'fullscreen', label: 'Completa', Icon: FullscreenModeIcon },
    ].map(({ position, label, Icon }) => (
      <button
        key={position}
        type="button"
        aria-pressed={value === position}
        onClick={() => onChange(position)}
        className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
          value === position ? 'pill-gold-soft' : 'text-slate-600 dark:text-slate-300 hover:bg-white/30 dark:hover:bg-white/5'
        }`}
      >
        <Icon /> {label}
      </button>
    ))}
  </div>
);

const ColorField = ({ label, tip, value, placeholder, onChange }) => {
  const id = useId();
  return (
    <div className="flex gap-2 items-center">
      <label htmlFor={id} className="inline-flex items-center text-xs font-bold text-slate-600 dark:text-slate-300">
        {label}
        <InfoTip text={tip} />
      </label>
      <input
        id={id}
        type="color"
        aria-label={`Color: ${label}`}
        value={resolveHexColor(value, placeholder)}
        onChange={(e) => onChange(e.target.value)}
        className="w-8 h-7 rounded-lg border border-white/60 cursor-pointer flex-shrink-0"
      />
      <input
        type="text"
        aria-label={`Código de color: ${label}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="glass-inner px-2.5 py-1 w-24 text-xs font-mono rounded-lg text-slate-800 dark:text-white"
      />
    </div>
  );
};

export const OverlayColorControls = ({ value, onChange, bgTip = 'Color de fondo del texto.', textTip = 'Color del texto.' }) => (
  <div className="flex flex-wrap gap-3 sm:gap-4">
    <ColorField label="Fondo" tip={bgTip} value={value.bgColor ?? DEFAULT_OVERLAY.bgColor}
      placeholder={DEFAULT_OVERLAY.bgColor} onChange={(bgColor) => onChange({ bgColor })} />
    <ColorField label="Texto" tip={textTip} value={value.textColor ?? DEFAULT_OVERLAY.textColor}
      placeholder={DEFAULT_OVERLAY.textColor} onChange={(textColor) => onChange({ textColor })} />
  </div>
);

export const OverlayTextFields = ({ value, onChange, autoFocus = false, textareaRows = 3 }) => {
  const id = useId();
  return (
    <div className="space-y-3">
      <div>
        <label htmlFor={id} className="inline-flex items-center text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
          Texto
          <InfoTip text="Mensaje que se mostrará como sobreimpresión en vivo." />
        </label>
        <textarea
          id={id}
          rows={textareaRows}
          autoFocus={autoFocus}
          value={value.text}
          onChange={(e) => onChange({ text: e.target.value })}
          className="w-full min-h-[70px] px-3.5 py-2.5 glass-inner rounded-xl text-sm text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-400"
          placeholder="Escribe el anuncio..."
        />
      </div>
      <OverlayColorControls value={value} onChange={onChange} />
    </div>
  );
};

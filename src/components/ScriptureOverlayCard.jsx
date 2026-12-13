/* eslint-disable react/prop-types */
import { BookIcon } from './Icons';
import {
  BIBLE_OVERLAY_DEFAULT_COLORS,
  DEFAULT_OVERLAY,
  isLightHexColor,
  resolveHexColor,
} from '../utils/overlayDefaults';
import { parseScriptureOverlay } from '../utils/biblePassage';

/**
 * Renders a broadcast Bible passage using Radio Hermón's native Scripture style
 * (`font-scripture` Newsreader serif, golden reference pill with BookIcon,
 * superscript verse numbers, and subtle Golden Silk framing) while honoring
 * the operator's chosen background and text colors.
 */
export default function ScriptureOverlayCard({
  text,
  title = '',
  bgColor,
  textColor,
  variant = 'inline',
  forceBible = false,
}) {
  const parsed = parseScriptureOverlay(text, title, { force: forceBible });
  const fallbackColors = parsed ? BIBLE_OVERLAY_DEFAULT_COLORS : DEFAULT_OVERLAY;
  const safeBg = resolveHexColor(bgColor, fallbackColors.bgColor);
  const safeText = resolveHexColor(textColor, fallbackColors.textColor);
  const lightSurface = isLightHexColor(safeBg);

  const isFullscreen = variant === 'fullscreen';
  const isTooltip = variant === 'tooltip';
  const isPreviewFullscreen = variant === 'preview-fullscreen';
  const isVideoOverlay = variant === 'video-overlay';
  const isVideoOverlayFullscreen = variant === 'video-overlay-fullscreen';
  const isAnyVideoOverlay = isVideoOverlay || isVideoOverlayFullscreen;

  // Harmonized Golden Silk accents that adapt cleanly to light or dark custom backgrounds
  const borderColor = lightSurface ? 'rgba(189, 143, 42, 0.34)' : 'rgba(223, 188, 88, 0.32)';
  const sheenGradient = lightSurface
    ? 'linear-gradient(155deg, rgba(255, 255, 255, 0.52) 0%, rgba(223, 188, 88, 0.11) 100%)'
    : 'linear-gradient(155deg, rgba(255, 255, 255, 0.08) 0%, rgba(223, 188, 88, 0.07) 100%)';
  const pillStyle = lightSurface
    ? {
        backgroundColor: 'rgba(189, 143, 42, 0.14)',
        color: '#8a6512',
        border: '1px solid rgba(189, 143, 42, 0.32)',
      }
    : {
        backgroundColor: 'rgba(223, 188, 88, 0.16)',
        color: '#f3d478',
        border: '1px solid rgba(223, 188, 88, 0.34)',
      };
  const accentColor = lightSurface ? '#9a7116' : '#f3d478';

  const cardStyle = {
    backgroundColor: safeBg,
    backgroundImage: sheenGradient,
    border: `1px solid ${borderColor}`,
    color: safeText,
  };

  if (!parsed) {
    return (
      <div
        className={`w-full text-center ${
          isFullscreen
            ? 'inline-block max-w-full rounded-2xl px-6 py-4 shadow-2xl'
            : isVideoOverlayFullscreen
              ? 'inline-block max-w-full rounded-2xl px-5 py-3 shadow-2xl backdrop-blur-md'
              : isVideoOverlay
                ? 'rounded-xl px-3 py-2 shadow-xl backdrop-blur-md max-h-28 overflow-y-auto'
                : isTooltip
                  ? 'rounded-xl px-3 py-2.5 max-h-40 overflow-y-auto shadow-inner'
                  : 'rounded-xl px-4 py-4 shadow-sm'
        }`}
        style={{ backgroundColor: safeBg, color: safeText }}
      >
        <div
          className={`font-bold whitespace-pre-wrap break-words ${
            isFullscreen
              ? 'text-2xl sm:text-4xl lg:text-6xl'
              : isVideoOverlayFullscreen
                ? 'text-lg sm:text-2xl lg:text-3xl leading-snug'
                : isVideoOverlay
                  ? 'text-xs sm:text-sm leading-snug'
                  : isTooltip
                    ? 'text-xs sm:text-[13px] leading-snug'
                    : 'text-base sm:text-lg'
          }`}
        >
          {text}
        </div>
      </div>
    );
  }

  const { reference, version, verses, isSingleQuote } = parsed;

  const containerPadding = isFullscreen
    ? 'px-6 py-7 sm:px-10 sm:py-10 rounded-3xl shadow-2xl'
    : isVideoOverlayFullscreen
      ? 'px-5 py-4 sm:px-7 sm:py-5 rounded-2xl shadow-2xl backdrop-blur-md max-h-[38vh] overflow-y-auto'
      : isVideoOverlay
        ? 'px-3 py-2.5 rounded-xl shadow-xl backdrop-blur-md max-h-[54%] overflow-y-auto'
        : isPreviewFullscreen
          ? 'px-5 py-5 sm:px-6 sm:py-6 rounded-2xl shadow-xl'
          : isTooltip
            ? 'px-3.5 py-3 rounded-xl max-h-44 overflow-y-auto shadow-inner'
            : 'px-4 py-4 sm:px-5 sm:py-5 rounded-2xl shadow-sm max-h-[46vh] overflow-y-auto';

  const pillSizeClass = isFullscreen
    ? 'px-4 py-1.5 text-sm sm:text-base gap-2'
    : isVideoOverlayFullscreen
      ? 'px-3 py-1 text-xs sm:text-sm gap-1.5'
      : isVideoOverlay || isTooltip
        ? 'px-2.5 py-0.5 text-[10px] sm:text-[11px] gap-1'
        : 'px-3.5 py-1 text-xs sm:text-sm gap-1.5';

  const singleQuoteClass = isFullscreen
    ? 'font-scripture italic text-2xl sm:text-4xl lg:text-[44px] leading-[1.55] font-medium text-center'
    : isVideoOverlayFullscreen
      ? 'font-scripture italic text-lg sm:text-2xl lg:text-[28px] leading-[1.45] font-medium text-center'
      : isVideoOverlay
        ? 'font-scripture italic text-xs sm:text-sm leading-[1.45] font-medium text-center'
        : isPreviewFullscreen
          ? 'font-scripture italic text-lg sm:text-xl leading-[1.6] font-medium text-center'
          : isTooltip
            ? 'font-scripture italic text-sm leading-[1.55] font-medium text-center'
            : 'font-scripture italic text-lg sm:text-[21px] leading-[1.6] font-medium text-center';

  const multiVerseClass = isFullscreen
    ? 'font-scripture text-xl sm:text-3xl lg:text-[34px] leading-[1.55] font-medium text-left'
    : isVideoOverlayFullscreen
      ? 'font-scripture text-base sm:text-xl lg:text-2xl leading-[1.45] font-medium text-left'
      : isVideoOverlay
        ? 'font-scripture text-xs sm:text-[13px] leading-[1.42] font-medium text-left'
        : isPreviewFullscreen
          ? 'font-scripture text-base sm:text-lg leading-[1.55] font-medium text-left'
          : isTooltip
            ? 'font-scripture text-[13px] leading-[1.5] font-medium text-left'
            : 'font-scripture text-base sm:text-lg leading-[1.58] font-medium text-left';

  const supClass = isFullscreen
    ? 'font-sans text-sm sm:text-lg font-extrabold mr-2 select-none'
    : isVideoOverlayFullscreen
      ? 'font-sans text-xs sm:text-sm font-extrabold mr-1.5 select-none'
      : isVideoOverlay || isTooltip
        ? 'font-sans text-[10px] font-extrabold mr-1 select-none'
        : 'font-sans text-xs sm:text-sm font-extrabold mr-1.5 select-none';

  return (
    <div className={`w-full ${containerPadding} ${isAnyVideoOverlay ? 'space-y-1.5' : 'space-y-3'}`} style={cardStyle}>
      {/* Top Reference Pill — matching MultiBibleCard & Daily Verse */}
      {reference && (
        <div className={`flex items-center ${isSingleQuote ? 'justify-center' : 'justify-between'} gap-2 flex-wrap`}>
          <span
            className={`inline-flex items-center rounded-full font-extrabold tracking-wide shadow-sm ${pillSizeClass}`}
            style={pillStyle}
          >
            <BookIcon className={isTooltip ? 'w-3 h-3 flex-shrink-0' : 'w-3.5 h-3.5 sm:w-4 sm:h-4 flex-shrink-0'} />
            <span>
              {reference}
              {version ? ` · ${version}` : ''}
            </span>
          </span>
        </div>
      )}

      {/* Scripture Body */}
      {verses.length === 0 ? (
        <p className={`${singleQuoteClass} opacity-65`}>
          Escribe un pasaje para ver la vista previa…
        </p>
      ) : isSingleQuote ? (
        <p className={`${singleQuoteClass} break-words`}>“{verses[0].text}”</p>
      ) : (
        <div className={isFullscreen ? 'space-y-3 sm:space-y-4' : 'space-y-2'}>
          {verses.map((item, idx) => (
            <p key={`${item.num || 'line'}-${idx}`} className={`${multiVerseClass} break-words`}>
              {item.num && (
                <sup className={supClass} style={{ color: accentColor }}>
                  {item.num}
                </sup>
              )}
              {item.text}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

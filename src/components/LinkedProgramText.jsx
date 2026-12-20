/* eslint-disable react/prop-types */
import { InstagramIcon } from './Icons';
import { splitTextWithInstagramLinks } from '../utils/programContact';

/**
 * Renders plain program/sponsor text while automatically turning any detected
 * Instagram handles (`@longyu.shop`) or Instagram profile URLs into live clickable links.
 */
export default function LinkedProgramText({ text = '', linkClassName = '' }) {
  const tokens = splitTextWithInstagramLinks(text);
  if (tokens.length === 0) return null;

  return (
    <>
      {tokens.map((token, idx) =>
        token.type === 'instagram' ? (
          <a
            key={`${token.handle}-${idx}`}
            href={token.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            title={`Abrir ${token.display} en Instagram`}
            className={`inline-flex items-center gap-1 font-bold accent-icon hover:underline underline-offset-2 align-baseline ${linkClassName}`}
          >
            <InstagramIcon className="w-3.5 h-3.5 inline-block flex-shrink-0 self-center" />
            <span>{token.display}</span>
          </a>
        ) : (
          <span key={idx}>{token.value}</span>
        )
      )}
    </>
  );
}

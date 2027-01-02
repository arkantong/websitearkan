import { PreviewImage } from './PreviewImage';
import { LinkDetail } from './LinkDetail';
import { useState } from 'react';
import { ArrowUpRight, Check, Copy, Pin } from 'lucide-react';
import { getDisplayDomain, getFaviconUrl } from '../utils/url';

function getTintIndex(str = '') {
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) % 5;
  }
  return Math.abs(hash) % 5;
}

export function LinkCard({ link, categoryName, onOpen, onCopy }) {
  const [detail, setDetail] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  const faviconUrl = getFaviconUrl(link.url);
  const displayDomain = getDisplayDomain(link.url);
  const fallbackLetter = (link.title || displayDomain || 'A').charAt(0).toUpperCase();
  const tintIndex = getTintIndex(link.categoryId || link.title);
  const watermarkWord = (displayDomain.split('.')[0] || link.title || 'link').slice(0, 12);

  const handleCopyClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    onCopy(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <article
      className={`link-card ${link.pinned ? 'pinned' : ''}`}
      onClickCapture={(e) => {
        // Any click on the card opens the popup first. Buttons and the popup itself work as usual.
        if (!e.currentTarget.contains(e.target) || e.target.closest('button')) return;
        e.preventDefault();
        e.stopPropagation();
        setDetail(true);
      }}
    >
      {/* Visual Preview Header (PrettySites-inspired, shown in Grid view) */}
      <a
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
        className={`link-card-preview tint-${tintIndex}`}
        onClick={() => onOpen(link.id)}
        aria-label={`Open ${link.title}`}
      >
        <div className="link-favicon" aria-hidden="true">
          {faviconUrl && !imgFailed ? (
            <img
              src={faviconUrl}
              alt=""
              loading="lazy"
              onError={() => setImgFailed(true)}
            />
          ) : (
            <span>{fallbackLetter}</span>
          )}
        </div>

        <PreviewImage link={link} className="preview-image" />
        <div className="preview-badge-group">
          <span className="preview-cat">{categoryName}</span>
          {link.pinned && (
            <span className="pin-chip" title="Featured" aria-label="Featured">
              <Pin size={11} />
            </span>
          )}
        </div>

        <span className="preview-watermark" aria-hidden="true">
          {watermarkWord}
        </span>
      </a>

      {/* Card Body */}
      <a
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
        className="link-card-anchor"
        onClick={() => onOpen(link.id)}
      >
        <div className="link-favicon list-favicon" aria-hidden="true">
          {faviconUrl && !imgFailed ? (
            <img
              src={faviconUrl}
              alt=""
              loading="lazy"
              onError={() => setImgFailed(true)}
            />
          ) : (
            <span>{fallbackLetter}</span>
          )}
        </div>

        <div
          className="link-card-body"
          role="button"
          tabIndex={0}
          onClick={() => setDetail(true)}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setDetail(true))}
        >
          <h3 className="link-title">{link.title}</h3>
          <div className="link-domain">
            <span>{displayDomain}</span>
            <ArrowUpRight size={12} style={{ opacity: 0.6, flexShrink: 0 }} />
          </div>
          {link.shortDescription && (
            <p className="link-description">{link.shortDescription}</p>
          )}
        </div>
      </a>

      {/* Read-only Card Footer */}
      <div className="link-card-footer">
        <div className="link-meta">
          <button
            type="button"
            className={`copy-pill-btn ${copied ? 'copied' : ''}`}
            onClick={handleCopyClick}
            aria-label={`Copy URL of ${link.title}`}
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          {link.clicks > 0 && (
            <span className="click-badge" title={`${link.clicks} times opened`}>
              {link.clicks}×
            </span>
          )}
        </div>

        <a
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="visit-link"
          onClick={() => onOpen(link.id)}
          aria-label={`Visit ${link.title}`}
        >
          <span>Visit</span>
          <ArrowUpRight size={13} />
        </a>
      </div>
      {detail && (
        <LinkDetail link={link} categoryName={categoryName} onOpen={onOpen} onClose={() => setDetail(false)} />
      )}
    </article>
  );
}

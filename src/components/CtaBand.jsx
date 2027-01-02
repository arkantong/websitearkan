import { ArrowRight, Check, Copy, Lock } from 'lucide-react';
import { useState } from 'react';

export function CtaBand({ totalLinks, totalCategories, onCopyShareUrl, onGoAdmin }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    onCopyShareUrl();
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section className="cta-section" aria-labelledby="cta-heading">
      <div className="cta-card">
        <div>
          <div className="cta-eyebrow">
            Direktori Publik · {totalLinks} tautan · {totalCategories} kategori
          </div>
          <h2 id="cta-heading" className="cta-title">
            Save this page and come back when you need a <em>reference</em>.
          </h2>
          <p className="cta-desc">
            Every link here is curated in a private admin panel, so it stays
            tidy, relevant, and ready to open from any device.
          </p>
        </div>

        <div className="cta-form-box">
          <div className="cta-public-actions">
            <button type="button" className="cta-submit-btn" onClick={handleCopy}>
              {copied ? <Check size={15} /> : <Copy size={15} />}
              <span>{copied ? 'Link Copied' : 'Copy Directory Link'}</span>
            </button>

            <a
              href="/admin"
              className="cta-outline-btn"
              onClick={(e) => {
                e.preventDefault();
                onGoAdmin();
              }}
            >
              <Lock size={14} />
              <span>Admin Login</span>
              <ArrowRight size={14} />
            </a>
          </div>

          <div className="cta-secondary-row">
            <span>The public page is read-only. Content is managed in the admin panel.</span>
          </div>
        </div>
      </div>
    </section>
  );
}

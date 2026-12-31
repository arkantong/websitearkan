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
            Simpan halaman ini, kembali saat butuh <em>referensi</em>.
          </h2>
          <p className="cta-desc">
            Semua tautan di sini dikurasi melalui panel admin pribadi agar tetap
            rapi, relevan, dan selalu siap dibuka dari perangkat mana pun.
          </p>
        </div>

        <div className="cta-form-box">
          <div className="cta-public-actions">
            <button type="button" className="cta-submit-btn" onClick={handleCopy}>
              {copied ? <Check size={15} /> : <Copy size={15} />}
              <span>{copied ? 'Tautan Tersalin' : 'Salin Tautan Direktori'}</span>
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
              <span>Masuk Admin</span>
              <ArrowRight size={14} />
            </a>
          </div>

          <div className="cta-secondary-row">
            <span>Halaman publik bersifat read-only. Perubahan konten dikelola melalui panel admin.</span>
          </div>
        </div>
      </div>
    </section>
  );
}

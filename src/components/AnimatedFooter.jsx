import { ArrowUp, ArrowUpRight, Lock } from 'lucide-react';

const TICKER_ITEMS = [
  'Dikurasi rapi',
  'Cepat dicari',
  'Light & Dark mode',
  'Read-only publik',
  'Admin Backend',
  'Typewolf Pairing',
  'Navbar Dropdown',
  'PrettySites Cards',
];

export function AnimatedFooter({
  profile,
  categories,
  onSelectCategory,
  onGoAdmin,
  onToggleTheme,
  theme,
}) {
  const wordmarkChars = (profile.name || 'Arkan').split('');
  const year = new Date().getFullYear();

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer className="site-footer" aria-label="Footer direktori">
      <div className="container">
        <div className="footer-top">
          <div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              <span
                className="brand-mark"
                style={{ backgroundColor: '#f6f4ef', color: '#111110' }}
                aria-hidden="true"
              >
                {(profile.name || 'A').charAt(0).toUpperCase()}
              </span>
              <span className="brand-word" style={{ color: '#f6f4ef' }}>
                {profile.name} Directory
              </span>
            </div>
            <p className="footer-brand-desc">
              Ruang kurasi tautan pribadi yang dirancang terinspirasi dari
              PrettySites, Navbar Gallery, Typewolf, CTA Gallery, dan Footer Design.
            </p>
          </div>

          <div>
            <h3 className="footer-col-title">Kategori</h3>
            <ul className="footer-col-list">
              <li>
                <button
                  type="button"
                  className="footer-link"
                  onClick={() => {
                    onSelectCategory('all');
                    scrollToTop();
                  }}
                >
                  Semua Link
                </button>
              </li>
              {categories.slice(0, 5).map((cat) => (
                <li key={cat.id}>
                  <button
                    type="button"
                    className="footer-link"
                    onClick={() => {
                      onSelectCategory(cat.id);
                      scrollToTop();
                    }}
                  >
                    {cat.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="footer-col-title">Navigasi</h3>
            <ul className="footer-col-list">
              <li>
                <button
                  type="button"
                  className="footer-link"
                  onClick={() => {
                    onSelectCategory('pinned');
                    scrollToTop();
                  }}
                >
                  Link Unggulan
                </button>
              </li>
              <li>
                <button type="button" className="footer-link" onClick={onToggleTheme}>
                  Ganti ke {theme === 'light' ? 'Dark' : 'Light'} Mode
                </button>
              </li>
              <li>
                <a
                  href="/admin"
                  className="footer-link"
                  onClick={(e) => {
                    e.preventDefault();
                    onGoAdmin();
                  }}
                >
                  <Lock size={13} style={{ opacity: 0.7 }} />
                  <span>Panel Admin</span>
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="footer-col-title">Tautan</h3>
            <ul className="footer-col-list">
              {(profile.socials || []).map((soc) => (
                <li key={soc.id}>
                  <a
                    href={soc.url}
                    target={soc.url.startsWith('mailto:') ? undefined : '_blank'}
                    rel={soc.url.startsWith('mailto:') ? undefined : 'noopener noreferrer'}
                    className="footer-link"
                  >
                    <span>{soc.label}</span>
                    <ArrowUpRight size={13} style={{ opacity: 0.6 }} />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Marquee strip */}
      <div className="footer-ticker" aria-hidden="true">
        <div className="ticker-track">
          {[...TICKER_ITEMS, ...TICKER_ITEMS].map((item, i) => (
            <span key={`${item}-${i}`}>
              {item} <span style={{ color: '#5eead4', marginLeft: 36 }}>✦</span>
            </span>
          ))}
        </div>
      </div>

      {/* Oversized animated interactive serif wordmark */}
      <div className="container footer-wordmark-wrap">
        <p className="footer-wordmark" aria-label={profile.name}>
          {wordmarkChars.map((ch, idx) => (
            <span key={`${ch}-${idx}`} className="word-char">
              {ch}
            </span>
          ))}
          <span className="word-char word-dot">.</span>
        </p>
      </div>

      <div className="container">
        <div className="footer-bottom">
          <span>
            © {year} {profile.name} Directory · Powered by Backend API
          </span>
          <button type="button" className="back-to-top" onClick={scrollToTop}>
            <span>Kembali ke atas</span>
            <ArrowUp size={13} />
          </button>
        </div>
      </div>
    </footer>
  );
}

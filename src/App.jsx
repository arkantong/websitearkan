import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  ChevronDown,
  LayoutGrid,
  List,
  Lock,
  Menu,
  Moon,
  Pin,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { api } from './services/api';
import { DEFAULT_CATEGORIES, DEFAULT_LINKS, DEFAULT_PROFILE } from './data/seedData';
import { LinkCard } from './components/LinkCard';
import { CtaBand } from './components/CtaBand';
import { AnimatedFooter } from './components/AnimatedFooter';
import { AdminPage } from './components/AdminPage';

const THEME_KEY = 'arkan_directory_theme_v2';
const VIEW_KEY = 'arkan_directory_view_v1';

function loadTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  return 'dark';
}

function loadView() {
  try {
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved === 'grid' || saved === 'list') return saved;
  } catch {
    // ignore
  }
  return 'grid';
}

export default function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname || '/');
  const [theme, setTheme] = useState(loadTheme);
  const [viewMode, setViewMode] = useState(loadView);

  // Server-backed directory state
  const [directory, setDirectory] = useState({
    profile: DEFAULT_PROFILE,
    categories: DEFAULT_CATEGORIES,
    links: DEFAULT_LINKS,
  });
  const [loadingDir, setLoadingDir] = useState(true);
  const [dirError, setDirError] = useState('');

  // Public filter/search state
  const [activeCategory, setActiveCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('manual');

  // Navbar dropdown & mobile drawer
  const [openDropdown, setOpenDropdown] = useState(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Toast
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);

  const searchInputRef = useRef(null);
  const navRef = useRef(null);

  const navigate = useCallback((to) => {
    if (window.location.pathname !== to) {
      window.history.pushState({}, '', to);
    }
    setPathname(to);
    setOpenDropdown(null);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname || '/');
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const showToast = useCallback((message) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(message);
    toastTimerRef.current = setTimeout(() => setToast(null), 2800);
  }, []);

  // Theme sync
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#002b42' : '#f6f4ef');
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_KEY, viewMode);
    } catch {
      // ignore
    }
  }, [viewMode]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  // Load directory from backend API
  const fetchDirectory = useCallback(async () => {
    try {
      const data = await api.getDirectory();
      setDirectory(data);
      setDirError('');
    } catch {
      setDirError('Tidak dapat terhubung ke server backend. Pastikan server API sedang berjalan.');
    } finally {
      setLoadingDir(false);
    }
  }, []);

  useEffect(() => {
    fetchDirectory();
  }, [fetchDirectory]);

  // Re-fetch when returning to public page so changes from Admin are always fresh
  useEffect(() => {
    if (!pathname.startsWith('/admin')) {
      fetchDirectory();
    }
  }, [pathname, fetchDirectory]);

  const { profile, categories, links } = directory;

  // Close dropdown on outside click
  useEffect(() => {
    const onPointerDown = (e) => {
      if (navRef.current && !navRef.current.contains(e.target)) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  // Keyboard shortcuts on public page
  useEffect(() => {
    if (pathname.startsWith('/admin')) return undefined;
    const onKeyDown = (e) => {
      const target = e.target;
      const isTyping =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setOpenDropdown(null);
        return;
      }

      if (e.key === '/' && !isTyping && !mobileMenuOpen) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (e.key === 'Escape') {
        if (mobileMenuOpen) setMobileMenuOpen(false);
        else if (openDropdown) setOpenDropdown(null);
        else if (searchQuery) setSearchQuery('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pathname, mobileMenuOpen, openDropdown, searchQuery]);

  // Ensure active category stays valid if admin deleted a category
  useEffect(() => {
    if (
      activeCategory !== 'all' &&
      activeCategory !== 'pinned' &&
      !categories.some((c) => c.id === activeCategory)
    ) {
      setActiveCategory('all');
    }
  }, [categories, activeCategory]);

  const categoryMap = useMemo(() => {
    const map = {};
    categories.forEach((c) => {
      map[c.id] = c.name;
    });
    return map;
  }, [categories]);

  const filteredLinks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    let result = links.filter((link) => {
      if (activeCategory === 'pinned' && !link.pinned) return false;
      if (
        activeCategory !== 'all' &&
        activeCategory !== 'pinned' &&
        link.categoryId !== activeCategory
      ) {
        return false;
      }
      if (!q) return true;
      const catName = (categoryMap[link.categoryId] || '').toLowerCase();
      const tagStr = Array.isArray(link.tags) ? link.tags.join(' ').toLowerCase() : '';
      return (
        link.title.toLowerCase().includes(q) ||
        link.url.toLowerCase().includes(q) ||
        (link.description || '').toLowerCase().includes(q) ||
        catName.includes(q) ||
        tagStr.includes(q)
      );
    });

    if (sortBy === 'newest') {
      result = [...result].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    } else if (sortBy === 'popular') {
      result = [...result].sort((a, b) => (b.clicks || 0) - (a.clicks || 0));
    } else if (sortBy === 'alpha') {
      result = [...result].sort((a, b) => a.title.localeCompare(b.title, 'id'));
    }

    return result;
  }, [links, activeCategory, searchQuery, sortBy, categoryMap]);

  const showPinnedSection =
    activeCategory === 'all' && !searchQuery.trim() && sortBy === 'manual';

  const pinnedLinks = useMemo(
    () => (showPinnedSection ? filteredLinks.filter((l) => l.pinned) : []),
    [showPinnedSection, filteredLinks]
  );

  const regularLinks = useMemo(
    () => (showPinnedSection ? filteredLinks.filter((l) => !l.pinned) : filteredLinks),
    [showPinnedSection, filteredLinks]
  );

  const handleOpenLink = (id) => {
    // Optimistically update local count and persist to backend
    setDirectory((prev) => ({
      ...prev,
      links: prev.links.map((l) => (l.id === id ? { ...l, clicks: (l.clicks || 0) + 1 } : l)),
    }));
    api.recordClick(id).catch(() => {
      // ignore click-tracking errors silently
    });
  };

  const handleCopyLink = async (link) => {
    try {
      await navigator.clipboard.writeText(link.url);
      showToast('Link disalin ke clipboard');
    } catch {
      showToast('Gagal menyalin link');
    }
  };

  const handleCopyShareUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      showToast('Tautan direktori disalin');
    } catch {
      showToast('Gagal menyalin tautan');
    }
  };

  // ---------------- Route: /admin ----------------
  if (pathname.startsWith('/admin')) {
    return (
      <>
        <AdminPage
          directory={directory}
          onDirectoryUpdate={setDirectory}
          theme={theme}
          onToggleTheme={toggleTheme}
          onGoHome={() => navigate('/')}
          showToast={showToast}
        />
        {toast && (
          <div className="toast-container" role="status" aria-live="polite">
            <div className="toast">
              <span>{toast}</span>
            </div>
          </div>
        )}
      </>
    );
  }

  // ---------------- Route: / (Read-only Public Directory) ----------------
  const pinnedCount = links.filter((l) => l.pinned).length;
  const listClass = viewMode === 'grid' ? 'links-grid' : 'links-list';

  return (
    <div className="app-shell">
      {/* Sticky Navbar (Navbar.gallery inspired) */}
      <header className="topbar" ref={navRef}>
        <div className="container topbar-inner">
          <div className="nav-left">
            <a href="#top" className="brand" aria-label={`${profile.name} Directory`}>
              <span className="brand-mark" aria-hidden="true">
                {(profile.name || 'A').charAt(0).toUpperCase()}
              </span>
              <span className="brand-word">{profile.name}</span>
              <span className="brand-index">INDEX</span>
            </a>

            <nav className="nav-links" aria-label="Navigasi utama">
              <div className="nav-item">
                <button
                  type="button"
                  id="nav-categories-trigger"
                  className={`nav-trigger ${openDropdown === 'categories' ? 'open' : ''}`}
                  onClick={() =>
                    setOpenDropdown((prev) => (prev === 'categories' ? null : 'categories'))
                  }
                  aria-expanded={openDropdown === 'categories'}
                >
                  <span>Kategori</span>
                  <ChevronDown size={14} className="chevron" />
                </button>

                {openDropdown === 'categories' && (
                  <div className="dropdown-panel" role="menu">
                    <div className="dropdown-label">Jelajahi Koleksi</div>
                    <div className="dropdown-grid">
                      <button
                        type="button"
                        className={`dropdown-item ${activeCategory === 'all' ? 'active' : ''}`}
                        onClick={() => {
                          setActiveCategory('all');
                          setOpenDropdown(null);
                        }}
                      >
                        <span>Semua Link</span>
                        <span className="dropdown-count">{links.length}</span>
                      </button>
                      <button
                        type="button"
                        className={`dropdown-item ${activeCategory === 'pinned' ? 'active' : ''}`}
                        onClick={() => {
                          setActiveCategory('pinned');
                          setOpenDropdown(null);
                        }}
                      >
                        <span className="dropdown-item-left">
                          <Pin size={13} />
                          <span>Unggulan</span>
                        </span>
                        <span className="dropdown-count">{pinnedCount}</span>
                      </button>
                      <div className="dropdown-divider" />
                      {categories.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          className={`dropdown-item ${activeCategory === cat.id ? 'active' : ''}`}
                          onClick={() => {
                            setActiveCategory(cat.id);
                            setOpenDropdown(null);
                          }}
                        >
                          <span>{cat.name}</span>
                          <span className="dropdown-count">
                            {links.filter((l) => l.categoryId === cat.id).length}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="nav-trigger"
                onClick={() => setActiveCategory('pinned')}
              >
                Unggulan
              </button>
            </nav>
          </div>

          <div className="search-wrapper" role="search">
            <Search size={15} className="search-icon" aria-hidden="true" />
            <input
              ref={searchInputRef}
              id="directory-search"
              type="text"
              className="search-input"
              placeholder="Cari link, domain, tag..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Cari link di direktori"
            />
            {searchQuery ? (
              <button
                type="button"
                className="search-clear"
                onClick={() => setSearchQuery('')}
                aria-label="Hapus pencarian"
              >
                <X size={14} />
              </button>
            ) : (
              <span className="search-kbd" aria-hidden="true">⌘K</span>
            )}
          </div>

          <div className="topbar-actions">
            <div className="segmented desktop-only" role="group" aria-label="Ubah tata letak">
              <button
                type="button"
                id="view-grid-btn"
                className={`segmented-btn ${viewMode === 'grid' ? 'active' : ''}`}
                onClick={() => setViewMode('grid')}
                title="Tampilan Grid"
                aria-label="Tampilan Grid"
                aria-pressed={viewMode === 'grid'}
              >
                <LayoutGrid size={14} />
              </button>
              <button
                type="button"
                id="view-list-btn"
                className={`segmented-btn ${viewMode === 'list' ? 'active' : ''}`}
                onClick={() => setViewMode('list')}
                title="Tampilan List"
                aria-label="Tampilan List"
                aria-pressed={viewMode === 'list'}
              >
                <List size={14} />
              </button>
            </div>

            <button
              type="button"
              id="theme-toggle-btn"
              className="btn btn-secondary btn-icon"
              onClick={toggleTheme}
              title={theme === 'light' ? 'Ganti ke Dark Mode' : 'Ganti ke Light Mode'}
              aria-label={theme === 'light' ? 'Aktifkan mode gelap' : 'Aktifkan mode terang'}
            >
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            </button>

            <a
              href="/admin"
              id="nav-admin-link"
              className="btn btn-primary desktop-only"
              onClick={(e) => {
                e.preventDefault();
                navigate('/admin');
              }}
            >
              <Lock size={13} />
              <span>Admin</span>
            </a>

            <button
              type="button"
              id="mobile-menu-trigger"
              className="btn btn-secondary btn-icon mobile-menu-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
            >
              <Menu size={18} />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="mobile-drawer-overlay"
          onClick={() => setMobileMenuOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Menu mobile"
        >
          <div className="mobile-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="mobile-drawer-header">
              <span className="brand-word">{profile.name}</span>
              <button
                type="button"
                className="action-btn"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Tutup menu"
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ position: 'relative' }}>
              <Search size={15} className="search-icon" aria-hidden="true" />
              <input
                type="text"
                className="search-input"
                placeholder="Cari link..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div className="mobile-drawer-section">
              <div className="dropdown-label">Kategori</div>
              <button
                type="button"
                className={`dropdown-item ${activeCategory === 'all' ? 'active' : ''}`}
                onClick={() => {
                  setActiveCategory('all');
                  setMobileMenuOpen(false);
                }}
              >
                <span>Semua Link</span>
                <span className="dropdown-count">{links.length}</span>
              </button>
              <button
                type="button"
                className={`dropdown-item ${activeCategory === 'pinned' ? 'active' : ''}`}
                onClick={() => {
                  setActiveCategory('pinned');
                  setMobileMenuOpen(false);
                }}
              >
                <span>Unggulan</span>
                <span className="dropdown-count">{pinnedCount}</span>
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`dropdown-item ${activeCategory === cat.id ? 'active' : ''}`}
                  onClick={() => {
                    setActiveCategory(cat.id);
                    setMobileMenuOpen(false);
                  }}
                >
                  <span>{cat.name}</span>
                  <span className="dropdown-count">
                    {links.filter((l) => l.categoryId === cat.id).length}
                  </span>
                </button>
              ))}
            </div>

            <div className="dropdown-divider" />

            <a
              href="/admin"
              className="btn btn-primary"
              onClick={(e) => {
                e.preventDefault();
                navigate('/admin');
              }}
            >
              <Lock size={14} />
              <span>Masuk Panel Admin</span>
            </a>
          </div>
        </div>
      )}

      <section className="velorah-hero" aria-label="Profil direktori">
        <video
          className="velorah-video"
          autoPlay
          loop
          muted
          playsInline
          aria-hidden="true"
          src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260314_131748_f2ca2a28-fed7-44c8-b9a9-bd9acdd5ec31.mp4"
        />
        <div className="velorah-content">
          <h1>
            Temukan <em>alat, game, dan inspirasi</em> dalam satu tempat.
          </h1>
          {profile.bio && <p>{profile.bio}</p>}
            {Array.isArray(profile.socials) && profile.socials.length > 0 && (
              <div className="hero-socials">
                {profile.socials.map((soc) => (
                  <a
                    key={soc.id}
                    href={soc.url}
                    target={soc.url.startsWith('mailto:') ? undefined : '_blank'}
                    rel={soc.url.startsWith('mailto:') ? undefined : 'noopener noreferrer'}
                    className="social-pill"
                  >
                    <span>{soc.label}</span>
                    <ArrowUpRight size={12} style={{ opacity: 0.6 }} />
                  </a>
                ))}
              </div>
            )}
          <a href="#direktori" className="liquid-glass">Mulai Jelajahi</a>
        </div>
      </section>

      {/* Main Public Content */}
      <main id="top" className="container main-content">
        <div id="direktori" />

        {dirError && (
          <div className="admin-error-box" style={{ marginBottom: 24 }} role="alert">
            {dirError}
          </div>
        )}

        {/* Filter Bar */}
        <nav className="filter-bar" aria-label="Filter kategori">
          <div className="category-pills">
            <button
              type="button"
              id="cat-pill-all"
              className={`pill ${activeCategory === 'all' ? 'active' : ''}`}
              onClick={() => setActiveCategory('all')}
            >
              <span>Semua</span>
              <span className="pill-count">{links.length}</span>
            </button>

            <button
              type="button"
              id="cat-pill-pinned"
              className={`pill ${activeCategory === 'pinned' ? 'active' : ''}`}
              onClick={() => setActiveCategory('pinned')}
            >
              <Pin size={12} />
              <span>Unggulan</span>
              <span className="pill-count">{pinnedCount}</span>
            </button>

            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                id={`cat-pill-${cat.id}`}
                className={`pill ${activeCategory === cat.id ? 'active' : ''}`}
                onClick={() => setActiveCategory(cat.id)}
              >
                <span>{cat.name}</span>
                <span className="pill-count">
                  {links.filter((l) => l.categoryId === cat.id).length}
                </span>
              </button>
            ))}
          </div>

          <select
            id="sort-select"
            className="sort-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            aria-label="Urutkan link"
          >
            <option value="manual">Urutan Kurasi</option>
            <option value="newest">Terbaru</option>
            <option value="popular">Sering Dibuka</option>
            <option value="alpha">Nama A–Z</option>
          </select>
        </nav>

        {/* Directory Listing */}
        {loadingDir && links.length === 0 ? (
          <div className="empty-state">
            <p className="empty-desc" style={{ margin: 0 }}>
              Memuat direktori...
            </p>
          </div>
        ) : filteredLinks.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">
              <Bookmark size={22} />
            </div>
            <h2 className="empty-title">
              {searchQuery ? 'Tidak ada link yang cocok' : 'Belum ada link di kategori ini'}
            </h2>
            <p className="empty-desc">
              {searchQuery
                ? `Coba kata kunci lain untuk pencarian "${searchQuery}".`
                : 'Pemilik direktori dapat menambahkan link baru melalui panel admin.'}
            </p>
            {searchQuery && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSearchQuery('')}
              >
                Reset Pencarian
              </button>
            )}
          </div>
        ) : (
          <>
            {pinnedLinks.length > 0 && (
              <section className="directory-section" aria-labelledby="pinned-heading">
                <div className="section-header">
                  <h2 id="pinned-heading" className="section-title">
                    Unggulan
                  </h2>
                  <span className="section-count">{pinnedLinks.length} terpilih</span>
                </div>
                <div className={listClass}>
                  {pinnedLinks.map((link) => (
                    <LinkCard
                      key={link.id}
                      link={link}
                      categoryName={categoryMap[link.categoryId] || 'Umum'}
                      onOpen={handleOpenLink}
                      onCopy={handleCopyLink}
                    />
                  ))}
                </div>
              </section>
            )}

            {regularLinks.length > 0 && (
              <section className="directory-section" aria-labelledby="all-links-heading">
                <div className="section-header">
                  <h2 id="all-links-heading" className="section-title">
                    {showPinnedSection
                      ? 'Semua Link'
                      : activeCategory === 'pinned'
                      ? 'Unggulan'
                      : activeCategory === 'all'
                      ? 'Hasil Pencarian'
                      : categoryMap[activeCategory] || 'Koleksi'}
                  </h2>
                  <span className="section-count">{regularLinks.length} item</span>
                </div>
                <div className={listClass}>
                  {regularLinks.map((link) => (
                    <LinkCard
                      key={link.id}
                      link={link}
                      categoryName={categoryMap[link.categoryId] || 'Umum'}
                      onOpen={handleOpenLink}
                      onCopy={handleCopyLink}
                    />
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {/* Public Read-Only CTA Band */}
        <CtaBand
          totalLinks={links.length}
          totalCategories={categories.length}
          onCopyShareUrl={handleCopyShareUrl}
          onGoAdmin={() => navigate('/admin')}
        />
      </main>

      <AnimatedFooter
        profile={profile}
        categories={categories}
        onSelectCategory={setActiveCategory}
        onGoAdmin={() => navigate('/admin')}
        onToggleTheme={toggleTheme}
        theme={theme}
      />

      {toast && (
        <div className="toast-container" role="status" aria-live="polite">
          <div className="toast">
            <span>{toast}</span>
          </div>
        </div>
      )}
    </div>
  );
}

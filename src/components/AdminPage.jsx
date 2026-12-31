import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  Check,
  Database,
  Download,
  FolderKanban,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  Moon,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Sun,
  Trash2,
  Upload,
  UserPen,
} from 'lucide-react';
import { api } from '../services/api';
import { getDisplayDomain, getFaviconUrl, generateId, normalizeUrl } from '../utils/url';
import { LinkModal } from './LinkModal';

function AdminFavicon({ url, title }) {
  const [failed, setFailed] = useState(false);
  const src = getFaviconUrl(url);
  const fallback = (title || 'L').charAt(0).toUpperCase();
  return (
    <div className="admin-row-favicon" aria-hidden="true">
      {src && !failed ? (
        <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <span>{fallback}</span>
      )}
    </div>
  );
}

export function AdminPage({
  directory,
  onDirectoryUpdate,
  theme,
  onToggleTheme,
  onGoHome,
  showToast,
}) {
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState(null);

  // Login form state
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  // Dashboard tabs
  const [activeTab, setActiveTab] = useState('links'); // links | categories | profile | data | account

  // Links management state
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState('all');
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [editingLink, setEditingLink] = useState(null);

  // Categories inline state
  const [newCatName, setNewCatName] = useState('');
  const [editingCatId, setEditingCatId] = useState(null);
  const [editingCatName, setEditingCatName] = useState('');

  // Profile form state
  const [profileForm, setProfileForm] = useState({
    name: '',
    handle: '',
    bio: '',
    initials: '',
    avatarUrl: '',
    socials: [],
  });
  const [savingProfile, setSavingProfile] = useState(false);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [accountError, setAccountError] = useState('');
  const [accountBusy, setAccountBusy] = useState(false);

  const fileInputRef = useRef(null);

  const { profile, categories, links } = directory;

  useEffect(() => {
    let active = true;
    api
      .getSession()
      .then((res) => {
        if (!active) return;
        if (res.authenticated && res.user) {
          setUser(res.user);
          setNewUsername(res.user.username);
        }
      })
      .catch(() => {
        // Ignore initial auth check errors
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setProfileForm({
      name: profile.name || '',
      handle: profile.handle || '',
      bio: profile.bio || '',
      initials: profile.initials || '',
      avatarUrl: profile.avatarUrl || '',
      socials: Array.isArray(profile.socials) ? profile.socials.map((s) => ({ ...s })) : [],
    });
  }, [profile]);

  const categoryMap = useMemo(() => {
    const map = {};
    categories.forEach((c) => {
      map[c.id] = c.name;
    });
    return map;
  }, [categories]);

  const filteredLinks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return links.filter((link) => {
      if (filterCat === 'pinned' && !link.pinned) return false;
      if (filterCat !== 'all' && filterCat !== 'pinned' && link.categoryId !== filterCat) {
        return false;
      }
      if (!q) return true;
      return (
        link.title.toLowerCase().includes(q) ||
        link.url.toLowerCase().includes(q) ||
        (link.description || '').toLowerCase().includes(q) ||
        (categoryMap[link.categoryId] || '').toLowerCase().includes(q)
      );
    });
  }, [links, filterCat, search, categoryMap]);

  const totalClicks = useMemo(
    () => links.reduce((sum, l) => sum + (Number(l.clicks) || 0), 0),
    [links]
  );

  const pinnedCount = useMemo(() => links.filter((l) => l.pinned).length, [links]);

  const handleUnauthorized = (err) => {
    if (err?.status === 401) {
      setUser(null);
      showToast('Sesi berakhir, silakan login ulang');
      return true;
    }
    return false;
  };

  // ---------------- Auth Actions ----------------
  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginBusy(true);
    setLoginError('');
    try {
      const res = await api.login(loginUsername, loginPassword);
      setUser(res.user);
      setNewUsername(res.user.username);
      setLoginPassword('');
      const freshDir = await api.getDirectory();
      onDirectoryUpdate(freshDir);
      showToast(`Selamat datang, ${res.user.username}`);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Login gagal.');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore logout error
    }
    setUser(null);
    showToast('Berhasil logout dari panel admin');
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setAccountError('');
    if (newPassword !== confirmPassword) {
      setAccountError('Konfirmasi password baru tidak cocok.');
      return;
    }
    setAccountBusy(true);
    try {
      const res = await api.changePassword({
        currentPassword,
        newPassword,
        newUsername,
      });
      setUser(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast('Akun admin berhasil diperbarui');
    } catch (err) {
      if (!handleUnauthorized(err)) {
        setAccountError(err instanceof Error ? err.message : 'Gagal memperbarui password.');
      }
    } finally {
      setAccountBusy(false);
    }
  };

  // ---------------- Link CRUD ----------------
  const handleSaveLink = async (payload) => {
    try {
      if (editingLink) {
        const res = await api.updateLink(editingLink.id, payload);
        onDirectoryUpdate(res.directory);
        showToast('Perubahan link disimpan ke server');
      } else {
        const res = await api.createLink(payload);
        onDirectoryUpdate(res.directory);
        showToast('Link baru ditambahkan');
      }
    } catch (err) {
      handleUnauthorized(err);
      throw err;
    }
  };

  const handleDeleteLink = async (link) => {
    if (!window.confirm(`Hapus link "${link.title}"?`)) return;
    try {
      const res = await api.deleteLink(link.id);
      onDirectoryUpdate(res.directory);
      showToast(`"${link.title}" dihapus`);
    } catch (err) {
      if (!handleUnauthorized(err)) showToast(err.message);
    }
  };

  const handleTogglePin = async (id) => {
    try {
      const res = await api.togglePin(id);
      onDirectoryUpdate(res.directory);
      showToast(res.link.pinned ? 'Link disematkan' : 'Sematan dilepas');
    } catch (err) {
      if (!handleUnauthorized(err)) showToast(err.message);
    }
  };

  const handleMoveLink = async (id, direction) => {
    try {
      const res = await api.moveLink(id, direction);
      onDirectoryUpdate(res.directory);
    } catch (err) {
      if (!handleUnauthorized(err)) showToast(err.message);
    }
  };

  // ---------------- Category CRUD ----------------
  const handleAddCategory = async (nameInput) => {
    const clean = String(nameInput || '').trim();
    if (!clean) return null;
    try {
      const res = await api.createCategory(clean);
      onDirectoryUpdate(res.directory);
      showToast(`Kategori "${res.category.name}" ditambahkan`);
      return res.category;
    } catch (err) {
      if (!handleUnauthorized(err)) showToast(err.message);
      throw err;
    }
  };

  const handleAddCategoryForm = async (e) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      await handleAddCategory(newCatName);
      setNewCatName('');
    } catch {
      // handled in toast
    }
  };

  const handleCommitRename = async () => {
    if (!editingCatId || !editingCatName.trim()) {
      setEditingCatId(null);
      return;
    }
    try {
      const res = await api.renameCategory(editingCatId, editingCatName);
      onDirectoryUpdate(res.directory);
      showToast('Nama kategori diperbarui');
    } catch (err) {
      if (!handleUnauthorized(err)) showToast(err.message);
    } finally {
      setEditingCatId(null);
      setEditingCatName('');
    }
  };

  const handleDeleteCategory = async (cat) => {
    if (categories.length <= 1) return;
    if (
      !window.confirm(
        `Hapus kategori "${cat.name}"? Semua link di kategori ini akan dipindahkan ke kategori pertama.`
      )
    ) {
      return;
    }
    try {
      const res = await api.deleteCategory(cat.id);
      onDirectoryUpdate(res.directory);
      if (filterCat === cat.id) setFilterCat('all');
      showToast(`Kategori "${cat.name}" dihapus`);
    } catch (err) {
      if (!handleUnauthorized(err)) showToast(err.message);
    }
  };

  // ---------------- Profile Save ----------------
  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const cleanSocials = profileForm.socials
        .filter((s) => s.label.trim() && s.url.trim())
        .map((s) => ({
          id: s.id || generateId('soc'),
          label: s.label.trim(),
          url: normalizeUrl(s.url),
        }));
      const res = await api.updateProfile({
        ...profileForm,
        socials: cleanSocials,
      });
      onDirectoryUpdate(res.directory);
      showToast('Profil publik diperbarui');
    } catch (err) {
      if (!handleUnauthorized(err)) showToast(err.message);
    } finally {
      setSavingProfile(false);
    }
  };

  // ---------------- Import / Reset ----------------
  const handleImportFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const res = await api.importData(parsed);
        onDirectoryUpdate(res.directory);
        showToast('Backup JSON berhasil diimpor ke server');
      } catch (err) {
        if (!handleUnauthorized(err)) {
          showToast(err instanceof Error ? err.message : 'File JSON tidak valid');
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleResetDemo = async () => {
    if (!window.confirm('Kembalikan data direktori ke contoh bawaan?')) return;
    try {
      const res = await api.resetData();
      onDirectoryUpdate(res.directory);
      showToast('Data dikembalikan ke contoh bawaan');
    } catch (err) {
      if (!handleUnauthorized(err)) showToast(err.message);
    }
  };

  // ---------------- Loading ----------------
  if (authLoading) {
    return (
      <div className="admin-auth-shell">
        <div className="admin-loading">Memeriksa sesi admin...</div>
      </div>
    );
  }

  // ---------------- Login Screen ----------------
  if (!user) {
    return (
      <div className="admin-auth-shell">
        <div className="admin-auth-topbar">
          <a
            href="/"
            className="btn btn-ghost btn-sm"
            onClick={(e) => {
              e.preventDefault();
              onGoHome();
            }}
          >
            <ArrowLeft size={14} />
            <span>Kembali ke Website</span>
          </a>
          <button
            type="button"
            className="btn btn-secondary btn-icon"
            onClick={onToggleTheme}
            aria-label="Ganti tema"
          >
            {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
          </button>
        </div>

        <div className="admin-login-card">
          <div className="admin-login-icon" aria-hidden="true">
            <Lock size={20} />
          </div>
          <div className="hero-eyebrow" style={{ marginBottom: 6 }}>
            {profile.name} Directory · Backend
          </div>
          <h1 className="admin-login-title">
            Admin <em>Console</em>
          </h1>
          <p className="admin-login-desc">
            Masuk untuk menambah, mengedit, mengurutkan tautan, serta mengelola kategori direktori.
          </p>

          <form onSubmit={handleLogin} className="admin-login-form">
            {loginError && (
              <div className="admin-error-box" role="alert">
                {loginError}
              </div>
            )}

            <div className="field">
              <label htmlFor="admin-username" className="field-label">Username</label>
              <input
                id="admin-username"
                type="text"
                className="input"
                placeholder="Masukkan username admin"
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                autoComplete="username"
                autoFocus
                required
              />
            </div>

            <div className="field">
              <label htmlFor="admin-password" className="field-label">Password</label>
              <input
                id="admin-password"
                type="password"
                className="input"
                placeholder="Masukkan password admin"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </div>

            <button
              type="submit"
              id="admin-login-submit"
              className="btn btn-primary admin-login-submit"
              disabled={loginBusy}
            >
              {loginBusy ? 'Memverifikasi...' : 'Masuk ke Panel Admin'}
            </button>
          </form>

          <p className="admin-login-hint">
            Kredensial dikelola lewat environment secrets server.
            <br />
            Ubah username/password kapan saja di tab <strong>Akun</strong>.
          </p>
        </div>
      </div>
    );
  }

  // ---------------- Authenticated Admin Workspace ----------------
  const canReorder = !search.trim() && filterCat === 'all';

  return (
    <div className="admin-shell">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        onChange={handleImportFile}
      />

      {/* Admin Topbar */}
      <header className="topbar">
        <div className="container topbar-inner">
          <div className="nav-left">
            <div className="brand">
              <span className="brand-mark" aria-hidden="true">
                {(profile.name || 'A').charAt(0).toUpperCase()}
              </span>
              <span className="brand-word">{profile.name}</span>
              <span className="brand-index">ADMIN</span>
            </div>
          </div>

          <div className="topbar-actions">
            <span className="admin-user-chip desktop-only">
              @{user.username}
            </span>

            <a
              href="/"
              className="btn btn-secondary btn-sm"
              onClick={(e) => {
                e.preventDefault();
                onGoHome();
              }}
            >
              <ArrowUpRight size={14} />
              <span className="desktop-only">Lihat Website</span>
            </a>

            <button
              type="button"
              id="admin-theme-toggle"
              className="btn btn-secondary btn-icon"
              onClick={onToggleTheme}
              aria-label="Ganti tema"
            >
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            </button>

            <button
              type="button"
              id="admin-logout-btn"
              className="btn btn-ghost btn-sm"
              onClick={handleLogout}
            >
              <LogOut size={14} />
              <span className="desktop-only">Logout</span>
            </button>
          </div>
        </div>
      </header>

      <main className="container admin-main">
        {/* Heading & Summary Metrics */}
        <div className="admin-header-row">
          <div>
            <div className="hero-eyebrow" style={{ marginBottom: 6 }}>
              Backend Content Manager
            </div>
            <h1 className="admin-page-title">
              Kelola <em>Direktori</em>
            </h1>
          </div>

          <button
            type="button"
            id="admin-add-link-btn"
            className="btn btn-primary"
            onClick={() => {
              setEditingLink(null);
              setLinkModalOpen(true);
            }}
          >
            <Plus size={15} />
            <span>Tambah Link</span>
          </button>
        </div>

        <section className="admin-stats-grid" aria-label="Ringkasan direktori">
          <div className="admin-stat-card">
            <span className="admin-stat-label">Total Link</span>
            <span className="admin-stat-value">{links.length}</span>
          </div>
          <div className="admin-stat-card">
            <span className="admin-stat-label">Kategori</span>
            <span className="admin-stat-value">{categories.length}</span>
          </div>
          <div className="admin-stat-card">
            <span className="admin-stat-label">Link Unggulan</span>
            <span className="admin-stat-value">{pinnedCount}</span>
          </div>
          <div className="admin-stat-card">
            <span className="admin-stat-label">Total Klik</span>
            <span className="admin-stat-value">{totalClicks}</span>
          </div>
        </section>

        {/* Tab Navigation */}
        <div className="admin-tabs" role="tablist" aria-label="Menu admin">
          <button
            type="button"
            id="tab-links"
            role="tab"
            aria-selected={activeTab === 'links'}
            className={`admin-tab ${activeTab === 'links' ? 'active' : ''}`}
            onClick={() => setActiveTab('links')}
          >
            <Link2 size={15} />
            <span>Links</span>
          </button>
          <button
            type="button"
            id="tab-categories"
            role="tab"
            aria-selected={activeTab === 'categories'}
            className={`admin-tab ${activeTab === 'categories' ? 'active' : ''}`}
            onClick={() => setActiveTab('categories')}
          >
            <FolderKanban size={15} />
            <span>Kategori</span>
          </button>
          <button
            type="button"
            id="tab-profile"
            role="tab"
            aria-selected={activeTab === 'profile'}
            className={`admin-tab ${activeTab === 'profile' ? 'active' : ''}`}
            onClick={() => setActiveTab('profile')}
          >
            <UserPen size={15} />
            <span>Profil</span>
          </button>
          <button
            type="button"
            id="tab-data"
            role="tab"
            aria-selected={activeTab === 'data'}
            className={`admin-tab ${activeTab === 'data' ? 'active' : ''}`}
            onClick={() => setActiveTab('data')}
          >
            <Database size={15} />
            <span>Data & Backup</span>
          </button>
          <button
            type="button"
            id="tab-account"
            role="tab"
            aria-selected={activeTab === 'account'}
            className={`admin-tab ${activeTab === 'account' ? 'active' : ''}`}
            onClick={() => setActiveTab('account')}
          >
            <KeyRound size={15} />
            <span>Akun</span>
          </button>
        </div>

        {/* ---------- Tab: Links ---------- */}
        {activeTab === 'links' && (
          <section className="admin-panel" aria-label="Manajemen link">
            <div className="admin-panel-toolbar">
              <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
                <Search size={15} className="search-icon" aria-hidden="true" />
                <input
                  id="admin-link-search"
                  type="text"
                  className="search-input"
                  style={{ maxWidth: '100%' }}
                  placeholder="Cari link di admin..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <select
                id="admin-cat-filter"
                className="sort-select"
                value={filterCat}
                onChange={(e) => setFilterCat(e.target.value)}
                aria-label="Filter kategori admin"
              >
                <option value="all">Semua Kategori ({links.length})</option>
                <option value="pinned">Unggulan ({pinnedCount})</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name} ({links.filter((l) => l.categoryId === cat.id).length})
                  </option>
                ))}
              </select>
            </div>

            {filteredLinks.length === 0 ? (
              <div className="empty-state" style={{ padding: '40px 20px' }}>
                <h3 className="empty-title">Belum ada link yang sesuai</h3>
                <p className="empty-desc">Coba ubah filter atau tambahkan link baru.</p>
              </div>
            ) : (
              <div className="admin-list">
                {filteredLinks.map((link) => {
                  const fullIdx = links.findIndex((l) => l.id === link.id);
                  return (
                    <div key={link.id} className="admin-row">
                      <AdminFavicon url={link.url} title={link.title} />

                      <div className="admin-row-info">
                        <div className="admin-row-title-line">
                          <span className="admin-row-title">{link.title}</span>
                          {link.pinned && (
                            <span className="admin-badge-pin">
                              <Pin size={10} /> Unggulan
                            </span>
                          )}
                          <span className="admin-badge-cat">
                            {categoryMap[link.categoryId] || 'Umum'}
                          </span>
                        </div>
                        <a
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="admin-row-domain"
                        >
                          {getDisplayDomain(link.url)}
                        </a>
                      </div>

                      <div className="admin-row-clicks desktop-only">
                        {link.clicks || 0} klik
                      </div>

                      <div className="card-actions">
                        <button
                          type="button"
                          className={`action-btn ${link.pinned ? 'pinned' : ''}`}
                          onClick={() => handleTogglePin(link.id)}
                          title={link.pinned ? 'Lepas sematan' : 'Sematkan'}
                          aria-label={`Pin ${link.title}`}
                        >
                          <Pin size={14} />
                        </button>
                        <button
                          type="button"
                          className="action-btn"
                          onClick={() => handleMoveLink(link.id, 'up')}
                          disabled={!canReorder || fullIdx <= 0}
                          title="Geser ke atas"
                          aria-label={`Geser ${link.title} ke atas`}
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          type="button"
                          className="action-btn"
                          onClick={() => handleMoveLink(link.id, 'down')}
                          disabled={!canReorder || fullIdx >= links.length - 1}
                          title="Geser ke bawah"
                          aria-label={`Geser ${link.title} ke bawah`}
                        >
                          <ArrowDown size={14} />
                        </button>
                        <button
                          type="button"
                          className="action-btn"
                          onClick={() => {
                            setEditingLink(link);
                            setLinkModalOpen(true);
                          }}
                          title="Edit link"
                          aria-label={`Edit ${link.title}`}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          className="action-btn danger"
                          onClick={() => handleDeleteLink(link)}
                          title="Hapus link"
                          aria-label={`Hapus ${link.title}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* ---------- Tab: Categories ---------- */}
        {activeTab === 'categories' && (
          <section className="admin-panel" aria-label="Manajemen kategori">
            <h2 className="admin-panel-title">Kelola Kategori</h2>
            <p className="admin-panel-desc">
              Kategori tampil sebagai navigasi dropdown di navbar dan filter pill di halaman publik.
            </p>

            <form onSubmit={handleAddCategoryForm} className="category-add-row" style={{ maxWidth: 460, marginBottom: 20 }}>
              <input
                id="admin-new-cat-input"
                type="text"
                className="input"
                placeholder="Nama kategori baru..."
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
              />
              <button type="submit" id="admin-add-cat-btn" className="btn btn-primary">
                <Plus size={15} />
                <span>Tambah</span>
              </button>
            </form>

            <div className="category-list" style={{ maxWidth: 560 }}>
              {categories.map((cat) => {
                const count = links.filter((l) => l.categoryId === cat.id).length;
                const isEditing = editingCatId === cat.id;

                return (
                  <div key={cat.id} className="category-item">
                    {isEditing ? (
                      <>
                        <input
                          type="text"
                          className="input"
                          style={{ padding: '6px 10px' }}
                          value={editingCatName}
                          onChange={(e) => setEditingCatName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleCommitRename();
                            if (e.key === 'Escape') setEditingCatId(null);
                          }}
                          autoFocus
                        />
                        <button
                          type="button"
                          className="action-btn"
                          onClick={handleCommitRename}
                          aria-label="Simpan nama kategori"
                        >
                          <Check size={15} />
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="category-item-name">{cat.name}</span>
                        <span className="dropdown-count" style={{ marginRight: 6 }}>
                          {count} link
                        </span>
                        <button
                          type="button"
                          className="action-btn"
                          onClick={() => {
                            setEditingCatId(cat.id);
                            setEditingCatName(cat.name);
                          }}
                          aria-label={`Edit kategori ${cat.name}`}
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          className="action-btn danger"
                          onClick={() => handleDeleteCategory(cat)}
                          disabled={categories.length <= 1}
                          aria-label={`Hapus kategori ${cat.name}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* ---------- Tab: Profile ---------- */}
        {activeTab === 'profile' && (
          <section className="admin-panel" aria-label="Edit profil">
            <h2 className="admin-panel-title">Profil Halaman Publik</h2>
            <p className="admin-panel-desc">
              Ubah nama direktori, handle, bio singkat, serta tautan sosial yang tampil di hero dan footer.
            </p>

            <form onSubmit={handleSaveProfile} style={{ maxWidth: 620, display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="field-row">
                <div className="field">
                  <label htmlFor="pf-name" className="field-label">Nama</label>
                  <input
                    id="pf-name"
                    type="text"
                    className="input"
                    value={profileForm.name}
                    onChange={(e) => setProfileForm((p) => ({ ...p, name: e.target.value }))}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="pf-handle" className="field-label">Handle</label>
                  <input
                    id="pf-handle"
                    type="text"
                    className="input"
                    value={profileForm.handle}
                    onChange={(e) => setProfileForm((p) => ({ ...p, handle: e.target.value }))}
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="pf-bio" className="field-label">Bio singkat</label>
                <textarea
                  id="pf-bio"
                  className="textarea"
                  value={profileForm.bio}
                  onChange={(e) => setProfileForm((p) => ({ ...p, bio: e.target.value }))}
                />
              </div>

              <div className="field-row">
                <div className="field">
                  <label htmlFor="pf-initials" className="field-label">Inisial</label>
                  <input
                    id="pf-initials"
                    type="text"
                    className="input"
                    maxLength={2}
                    value={profileForm.initials}
                    onChange={(e) =>
                      setProfileForm((p) => ({ ...p, initials: e.target.value.toUpperCase() }))
                    }
                  />
                </div>
                <div className="field">
                  <label htmlFor="pf-avatar" className="field-label">URL Avatar (opsional)</label>
                  <input
                    id="pf-avatar"
                    type="text"
                    className="input"
                    placeholder="https://..."
                    value={profileForm.avatarUrl}
                    onChange={(e) => setProfileForm((p) => ({ ...p, avatarUrl: e.target.value }))}
                  />
                </div>
              </div>

              <div className="field">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="field-label">Tautan Sosial</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() =>
                      setProfileForm((p) => ({
                        ...p,
                        socials: [...p.socials, { id: generateId('soc'), label: '', url: '' }],
                      }))
                    }
                  >
                    <Plus size={13} />
                    <span>Tambah</span>
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {profileForm.socials.map((soc) => (
                    <div key={soc.id} style={{ display: 'flex', gap: 8 }}>
                      <input
                        type="text"
                        className="input"
                        style={{ flex: '0 0 130px' }}
                        placeholder="Label"
                        value={soc.label}
                        onChange={(e) =>
                          setProfileForm((p) => ({
                            ...p,
                            socials: p.socials.map((s) =>
                              s.id === soc.id ? { ...s, label: e.target.value } : s
                            ),
                          }))
                        }
                      />
                      <input
                        type="text"
                        className="input"
                        style={{ flex: 1 }}
                        placeholder="https://..."
                        value={soc.url}
                        onChange={(e) =>
                          setProfileForm((p) => ({
                            ...p,
                            socials: p.socials.map((s) =>
                              s.id === soc.id ? { ...s, url: e.target.value } : s
                            ),
                          }))
                        }
                      />
                      <button
                        type="button"
                        className="action-btn danger"
                        style={{ alignSelf: 'center' }}
                        onClick={() =>
                          setProfileForm((p) => ({
                            ...p,
                            socials: p.socials.filter((s) => s.id !== soc.id),
                          }))
                        }
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <button type="submit" className="btn btn-primary" disabled={savingProfile}>
                  {savingProfile ? 'Menyimpan...' : 'Simpan Profil'}
                </button>
              </div>
            </form>
          </section>
        )}

        {/* ---------- Tab: Data & Backup ---------- */}
        {activeTab === 'data' && (
          <section className="admin-panel" aria-label="Backup dan data">
            <h2 className="admin-panel-title">Backup & Sinkronisasi Data</h2>
            <p className="admin-panel-desc">
              Semua data tersimpan di server backend (<code>server/data/store.json</code>). Unduh backup JSON kapan saja atau pulihkan dari file.
            </p>

            <div className="admin-data-cards">
              <div className="admin-data-card">
                <h3>Export Backup JSON</h3>
                <p>Unduh seluruh profil, kategori, dan link saat ini dalam satu file JSON.</p>
                <a href={api.exportUrl} className="btn btn-secondary btn-sm">
                  <Download size={14} />
                  <span>Unduh JSON</span>
                </a>
              </div>

              <div className="admin-data-card">
                <h3>Import File JSON</h3>
                <p>Timpa data server dengan file backup JSON direktori yang valid.</p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={14} />
                  <span>Pilih File JSON</span>
                </button>
              </div>

              <div className="admin-data-card">
                <h3>Reset Data Contoh</h3>
                <p>Kembalikan isi profil, kategori, dan 14 tautan bawaan awal.</p>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ color: 'var(--danger)' }}
                  onClick={handleResetDemo}
                >
                  <RotateCcw size={14} />
                  <span>Reset ke Default</span>
                </button>
              </div>
            </div>
          </section>
        )}

        {/* ---------- Tab: Account ---------- */}
        {activeTab === 'account' && (
          <section className="admin-panel" aria-label="Pengaturan akun admin">
            <h2 className="admin-panel-title">Keamanan Akun Admin</h2>
            <p className="admin-panel-desc">
              Ubah username atau password admin. Setelah disimpan, semua sesi lama akan otomatis diperbarui.
            </p>

            <form
              onSubmit={handleChangePassword}
              style={{ maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              {accountError && (
                <div className="admin-error-box" role="alert">
                  {accountError}
                </div>
              )}

              <div className="field">
                <label htmlFor="acc-username" className="field-label">Username Admin</label>
                <input
                  id="acc-username"
                  type="text"
                  className="input"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="acc-current" className="field-label">Password Saat Ini</label>
                <input
                  id="acc-current"
                  type="password"
                  className="input"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="acc-new" className="field-label">Password Baru</label>
                <input
                  id="acc-new"
                  type="password"
                  className="input"
                  placeholder="Minimal 6 karakter"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="acc-confirm" className="field-label">Ulangi Password Baru</label>
                <input
                  id="acc-confirm"
                  type="password"
                  className="input"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>

              <div>
                <button type="submit" className="btn btn-primary" disabled={accountBusy}>
                  {accountBusy ? 'Memperbarui...' : 'Simpan Kredensial'}
                </button>
              </div>
            </form>
          </section>
        )}
      </main>

      <LinkModal
        isOpen={linkModalOpen}
        editingLink={editingLink}
        categories={categories}
        defaultCategoryId={
          filterCat !== 'all' && filterCat !== 'pinned' ? filterCat : categories[0]?.id
        }
        onClose={() => setLinkModalOpen(false)}
        onSave={handleSaveLink}
        onQuickAddCategory={handleAddCategory}
      />
    </div>
  );
}

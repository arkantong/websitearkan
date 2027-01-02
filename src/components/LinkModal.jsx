import { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { isValidUrl, suggestTitleFromUrl } from '../utils/url';

export function LinkModal({
  isOpen,
  editingLink,
  categories,
  defaultCategoryId,
  onClose,
  onSave,
  onQuickAddCategory,
}) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [pinned, setPinned] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [showNewCat, setShowNewCat] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingLink) {
      setUrl(editingLink.url || '');
      setTitle(editingLink.title || '');
      setDescription(editingLink.description || '');
      setShortDescription(editingLink.shortDescription || '');
      setCategoryId(editingLink.categoryId || categories[0]?.id || '');
      setTagsText(Array.isArray(editingLink.tags) ? editingLink.tags.join(', ') : '');
      setPinned(Boolean(editingLink.pinned));
    } else {
      setUrl('');
      setTitle('');
      setDescription('');
      setShortDescription('');
      setCategoryId(defaultCategoryId || categories[0]?.id || '');
      setTagsText('');
      setPinned(false);
    }
    setShowNewCat(false);
    setNewCategoryName('');
    setError('');
    setSubmitting(false);
  }, [isOpen, editingLink, categories, defaultCategoryId]);

  if (!isOpen) return null;

  const handleUrlBlur = () => {
    if (!title.trim() && isValidUrl(url)) {
      const suggestion = suggestTitleFromUrl(url);
      if (suggestion) setTitle(suggestion);
    }
  };

  const handleCreateQuickCategory = async () => {
    const clean = newCategoryName.trim();
    if (!clean) return;
    try {
      const created = await onQuickAddCategory(clean);
      if (created?.id) {
        setCategoryId(created.id);
        setNewCategoryName('');
        setShowNewCat(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambahkan kategori.');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isValidUrl(url)) {
      setError('Masukkan URL yang valid, misalnya https://example.com');
      return;
    }
    if (!title.trim()) {
      setError('Judul link wajib diisi.');
      return;
    }
    const tags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    setSubmitting(true);
    setError('');
    try {
      await onSave({
        url,
        title,
        description,
        shortDescription,
        categoryId: categoryId || categories[0]?.id,
        tags,
        pinned,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan link ke server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="link-modal-title"
      onClick={onClose}
    >
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="link-modal-title" className="modal-title">
            {editingLink ? 'Edit Link' : 'Tambah Link Baru'}
          </h2>
          <button
            type="button"
            className="action-btn"
            onClick={onClose}
            aria-label="Tutup modal"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {error && <div className="field-error" role="alert">{error}</div>}

            <div className="field">
              <label htmlFor="link-url" className="field-label">URL</label>
              <input
                id="link-url"
                type="text"
                className="input"
                placeholder="https://github.com/..."
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  if (error) setError('');
                }}
                onBlur={handleUrlBlur}
                autoFocus
                required
              />
            </div>

            <div className="field">
              <label htmlFor="link-title" className="field-label">Judul</label>
              <input
                id="link-title"
                type="text"
                className="input"
                placeholder="Nama website atau catatan singkat"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (error) setError('');
                }}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="link-short" className="field-label">Short description (shown under the title)</label>
              <input
                id="link-short"
                className="input"
                maxLength={120}
                value={shortDescription}
                onChange={(e) => setShortDescription(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="link-desc" className="field-label">Deskripsi (opsional)</label>
              <textarea
                id="link-desc"
                className="textarea"
                placeholder="Catatan singkat tentang kegunaan link ini..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label htmlFor="link-category" className="field-label">Kategori</label>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--accent-text)', padding: '2px 6px', borderRadius: '6px' }}
                  onClick={() => setShowNewCat((v) => !v)}
                >
                  <Plus size={12} style={{ verticalAlign: 'middle', marginRight: 3 }} />
                  Kategori baru
                </button>
              </div>
              <select
                id="link-category"
                className="select"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>

              {showNewCat && (
                <div className="category-add-row" style={{ marginTop: 6 }}>
                  <input
                    type="text"
                    className="input"
                    placeholder="Nama kategori baru"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleCreateQuickCategory();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={handleCreateQuickCategory}
                  >
                    Tambah
                  </button>
                </div>
              )}
            </div>

            <div className="field">
              <label htmlFor="link-tags" className="field-label">Tag (opsional)</label>
              <input
                id="link-tags"
                type="text"
                className="input"
                placeholder="Pisahkan dengan koma, misal: referensi, favorit"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
              />
            </div>

            <label className="checkbox-row">
              <input
                id="link-pinned"
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
              />
              <span>Sematkan di bagian Unggulan</span>
            </label>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
              Batal
            </button>
            <button type="submit" className="btn btn-primary" id="save-link-btn" disabled={submitting}>
              {submitting ? 'Menyimpan...' : editingLink ? 'Simpan Perubahan' : 'Simpan Link'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

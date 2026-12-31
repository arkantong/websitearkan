async function request(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const error = new Error(data?.error || `Permintaan gagal (${res.status})`);
    error.status = res.status;
    throw error;
  }
  return data;
}

export const api = {
  // Public
  getDirectory: () => request('/api/directory'),
  recordClick: (linkId) => request(`/api/links/${encodeURIComponent(linkId)}/click`, { method: 'POST' }),

  // Auth
  getSession: () => request('/api/auth/me'),
  login: (username, password) =>
    request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  changePassword: (payload) =>
    request('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Admin Links
  createLink: (payload) =>
    request('/api/admin/links', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateLink: (id, payload) =>
    request(`/api/admin/links/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteLink: (id) =>
    request(`/api/admin/links/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  togglePin: (id) =>
    request(`/api/admin/links/${encodeURIComponent(id)}/pin`, {
      method: 'POST',
    }),
  moveLink: (id, direction) =>
    request(`/api/admin/links/${encodeURIComponent(id)}/move`, {
      method: 'POST',
      body: JSON.stringify({ direction }),
    }),

  // Admin Categories
  createCategory: (name) =>
    request('/api/admin/categories', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  renameCategory: (id, name) =>
    request(`/api/admin/categories/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ name }),
    }),
  deleteCategory: (id) =>
    request(`/api/admin/categories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Admin Profile & Backup
  updateProfile: (payload) =>
    request('/api/admin/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  importData: (payload) =>
    request('/api/admin/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  resetData: () =>
    request('/api/admin/reset', {
      method: 'POST',
    }),
  exportUrl: '/api/admin/export',
};

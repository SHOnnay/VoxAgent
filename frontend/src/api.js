const BASE = import.meta.env.VITE_API_BASE || '/api';

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

export const api = {
  getIndustries: () => request('/sessions/meta/industries'),

  createSession: (customerName, customerPhone, industry) =>
    request('/sessions', {
      method: 'POST',
      body: JSON.stringify({ customerName, customerPhone, industry }),
    }),

  getSession: (id) => request(`/sessions/${id}`),

  sendMessage: (sessionId, content) =>
    request(`/sessions/${sessionId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    }),

  closeSession: (sessionId) =>
    request(`/sessions/${sessionId}/close`, { method: 'POST' }),

  // Admin
  getStats: (secret) =>
    request('/admin/stats', { headers: { 'x-admin-secret': secret } }),

  getAdminSessions: (secret, page = 1, filters = {}) => {
    const q = new URLSearchParams({ page, ...filters });
    return request(`/admin/sessions?${q}`, { headers: { 'x-admin-secret': secret } });
  },

  getEscalations: (secret) =>
    request('/admin/escalations', { headers: { 'x-admin-secret': secret } }),

  resolveEscalation: (secret, id, note, resolvedBy) =>
    request(`/admin/escalations/${id}/resolve`, {
      method: 'PATCH',
      headers: { 'x-admin-secret': secret },
      body: JSON.stringify({ note, resolvedBy }),
    }),

  getTranscript: (secret, sessionId) =>
    request(`/admin/session/${sessionId}/transcript`, { headers: { 'x-admin-secret': secret } }),

  getQuality: (secret) =>
    request('/admin/quality', { headers: { 'x-admin-secret': secret } }),

  getSla: (secret) =>
    request('/admin/sla', { headers: { 'x-admin-secret': secret } }),

  getKnowledge: (secret, industry) =>
    request(`/admin/knowledge/${industry}`, { headers: { 'x-admin-secret': secret } }),

  updateKnowledge: (secret, industry, content) =>
    request(`/admin/knowledge/${industry}`, {
      method: 'PUT',
      headers: { 'x-admin-secret': secret },
      body: JSON.stringify({ content }),
    }),
};

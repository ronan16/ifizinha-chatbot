const BASE = import.meta.env.VITE_API_BASE || 'http://localhost:8787';

async function jsonFetch(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(opts.headers||{}) },
    body: JSON.stringify(opts.body || {})
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export const api = {
  chat: (question) => jsonFetch('/chat', { body: { question } }),
  kbCreate: (payload) => jsonFetch('/kb', { body: payload }),
  health: async () => (await fetch(`${BASE}/health`)).json()
}

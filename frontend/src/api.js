const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

export function assetUrl(url) {
  if (!url) return null;
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  return `${API_BASE}${url}`;
}

export function getToken() {
  return localStorage.getItem('ffl_admin_token');
}

export function setToken(token) {
  if (token) {
    localStorage.setItem('ffl_admin_token', token);
  } else {
    localStorage.removeItem('ffl_admin_token');
  }
}

async function request(path, options = {}) {
  const token = getToken();
  const headers = { ...(options.headers || {}) };
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 204) {
    return null;
  }

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const err = new Error(data?.detail || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  get: (path) => request(path, { method: 'GET' }),
  post: (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) }),
  patch: (path, body) => request(path, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: (path) => request(path, { method: 'DELETE' }),
  upload: (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return request('/api/v1/admin/uploads', { method: 'POST', body: fd });
  },
  uploadPlayers: (seasonId, file, autoCreateTeams = true) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('auto_create_teams', autoCreateTeams ? 'true' : 'false');
    return request(`/api/v1/admin/seasons/${seasonId}/import-players`, {
      method: 'POST',
      body: fd,
    });
  },
};

export function getClientId() {
  const key = 'ffl_client_id';
  try {
    let id = localStorage.getItem(key);
    if (!id) {
      id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(key, id);
    }
    return id;
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function detectClientMode() {
  try {
    if (window.navigator?.standalone === true) return 'installed';
    const modes = ['standalone', 'fullscreen', 'minimal-ui'];
    if (modes.some((m) => window.matchMedia?.(`(display-mode: ${m})`).matches)) {
      return 'installed';
    }
  } catch {
    // ignore
  }
  return 'browser';
}

export function detectClientPlatform() {
  try {
    const ua = navigator.userAgent || '';
    const isIOS =
      /iphone|ipad|ipod/i.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (isIOS) return 'ios';
    if (/android/i.test(ua)) return 'android';
    return 'desktop';
  } catch {
    return 'other';
  }
}

export function sendTelemetryPing(event = 'visit') {
  try {
    const payload = JSON.stringify({
      client_id: getClientId(),
      mode: event === 'installed' ? 'installed' : detectClientMode(),
      platform: detectClientPlatform(),
      event,
    });
    fetch(`${API_BASE}/api/v1/telemetry/ping`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // best-effort telemetry
  }
}

export function createLiveSocket(onMessage, onStatusChange, options = {}) {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const baseHost = API_BASE
    ? API_BASE.replace(/^http/, 'ws')
    : `${proto}//${window.location.host}`;
  const params = new URLSearchParams({ client_id: getClientId() });
  if (options.includeAuth) {
    const token = getToken();
    if (token) {
      params.set('token', token);
    }
  }
  const wsUrl = `${baseHost}/ws/live?${params.toString()}`;

  let ws = null;
  let closedByClient = false;
  let retryTimeout = null;

  function connect() {
    if (closedByClient) return;
    try {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => {
        onStatusChange?.(true);
      };
      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          onMessage?.(payload);
        } catch {
          onMessage?.({ type: 'tick' });
        }
      };
      ws.onclose = () => {
        onStatusChange?.(false);
        if (!closedByClient) {
          retryTimeout = setTimeout(connect, 3000);
        }
      };
      ws.onerror = () => {
        ws?.close();
      };
    } catch {
      onStatusChange?.(false);
      retryTimeout = setTimeout(connect, 5000);
    }
  }

  connect();

  return () => {
    closedByClient = true;
    if (retryTimeout) clearTimeout(retryTimeout);
    ws?.close();
  };
}

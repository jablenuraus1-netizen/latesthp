import { useAuthStore } from '../store/auth.store';

export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  error: string | null;
}

async function parseApiEnvelope<T>(res: Response): Promise<ApiEnvelope<T>> {
  const text = await res.text();
  if (!text) {
    throw new Error(`Backend API returned an empty response (HTTP ${res.status}). Please try again.`);
  }
  const contentType = res.headers.get('content-type') ?? '';
  const trimmed = text.trimStart();
  if (!contentType.includes('application/json') && (trimmed.startsWith('<') || contentType.includes('text/html'))) {
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new Error(`Server is temporarily unavailable (HTTP ${res.status}). Please wait a moment and try again.`);
    }
    if (res.redirected || res.status === 302 || res.status === 401 || res.status === 403) {
      throw new Error('Your preview session expired. Please refresh the page and sign in again.');
    }
    throw new Error(`Expected JSON from API but received HTML (HTTP ${res.status}). Please refresh the page.`);
  }
  try {
    return JSON.parse(text) as ApiEnvelope<T>;
  } catch {
    throw new Error(`Invalid JSON response from server (HTTP ${res.status}). Please try again.`);
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = useAuthStore.getState().accessToken;
  const headers = new Headers(init.headers);
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  if (!headers.has('Content-Type') && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const fetchOpts: RequestInit = { credentials: 'include', ...init, headers };
  const res = await fetch(`/api${path}`, fetchOpts);
  if (res.status === 401 && path !== '/auth/login') {
    const refreshToken = useAuthStore.getState().refreshToken;
    if (refreshToken) {
      const r = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (r.ok) {
        const json = await parseApiEnvelope<{ accessToken: string }>(r);
        if (json.success && json.data?.accessToken) {
          useAuthStore.getState().setAccessToken(json.data.accessToken);
          headers.set('Authorization', `Bearer ${json.data.accessToken}`);
          const retry = await fetch(`/api${path}`, { credentials: 'include', ...init, headers });
          const retryJson = await parseApiEnvelope<T>(retry);
          if (!retry.ok || !retryJson.success) throw new Error(retryJson.error ?? 'Request failed');
          return retryJson.data;
        }
      }
    }
    useAuthStore.getState().logout();
  }

  const json = await parseApiEnvelope<T>(res);
  if (!res.ok || !json.success) throw new Error(json.error ?? 'Request failed');
  return json.data;
}

export async function downloadAuthedFile(path: string, filename: string) {
  const token = useAuthStore.getState().accessToken;
  const res = await fetch(`/api${path}`, {
    credentials: 'include',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error('Export failed');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

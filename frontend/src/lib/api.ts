/**
 * Lightweight typed fetch wrapper.
 *
 *  - Adds `Authorization: Bearer <token>` from the auth store.
 *  - Sends cookies on every call (`credentials: 'include'`) so the refresh cookie travels.
 *  - On `401 INVALID_TOKEN`, attempts a single in-flight refresh and replays the original request.
 *
 * Refresh is single-flighted (a shared promise) so a burst of parallel 401s doesn't
 * spawn N refresh calls.
 */
import { useAuth } from '@/store/auth';

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

export interface ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;
}

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_URL}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) return null;
      const json = await res.json();
      const token: string | undefined = json?.data?.accessToken;
      if (!token) return null;
      useAuth.getState().setAccessToken(token);
      return token;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export interface RequestOpts extends Omit<RequestInit, 'body'> {
  body?: unknown;
  /** Set true to bypass refresh-on-401 (used by /auth/refresh itself). */
  skipAuth?: boolean;
  /** When passed, sent as multipart/form-data — used by file upload (with progress). */
  form?: FormData;
}

export async function api<T = unknown>(path: string, opts: RequestOpts = {}): Promise<T> {
  const { body, form, skipAuth, headers, ...rest } = opts;
  const init: RequestInit = {
    ...rest,
    credentials: 'include',
    headers: {
      ...(form ? {} : { 'Content-Type': 'application/json' }),
      ...(headers as Record<string, string> | undefined),
    },
  };
  if (body !== undefined) init.body = JSON.stringify(body);
  if (form) init.body = form;

  if (!skipAuth) {
    const token = useAuth.getState().accessToken;
    if (token) (init.headers as Record<string, string>).Authorization = `Bearer ${token}`;
  }

  let res = await fetch(`${API_URL}${path}`, init);

  if (res.status === 401 && !skipAuth) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      (init.headers as Record<string, string>).Authorization = `Bearer ${newToken}`;
      res = await fetch(`${API_URL}${path}`, init);
    } else {
      useAuth.getState().clear();
    }
  }

  const text = await res.text();
  const data = text ? safeJson(text) : undefined;

  if (!res.ok) {
    const err = new Error(
      (data as any)?.error?.message ?? `Request failed (${res.status})`,
    ) as ApiError;
    err.status = res.status;
    err.code = (data as any)?.error?.code;
    err.details = (data as any)?.error?.details;
    throw err;
  }

  return ((data as any)?.data ?? data) as T;
}

export async function apiRaw<T = unknown>(path: string, opts: RequestOpts = {}): Promise<{ data: T; meta?: any }> {
  const { body, form, skipAuth, headers, ...rest } = opts;
  const init: RequestInit = {
    ...rest,
    credentials: 'include',
    headers: {
      ...(form ? {} : { 'Content-Type': 'application/json' }),
      ...(headers as Record<string, string> | undefined),
    },
  };
  if (body !== undefined) init.body = JSON.stringify(body);
  if (form) init.body = form;

  if (!skipAuth) {
    const token = useAuth.getState().accessToken;
    if (token) (init.headers as Record<string, string>).Authorization = `Bearer ${token}`;
  }

  let res = await fetch(`${API_URL}${path}`, init);
  if (res.status === 401 && !skipAuth) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      (init.headers as Record<string, string>).Authorization = `Bearer ${newToken}`;
      res = await fetch(`${API_URL}${path}`, init);
    }
  }
  const text = await res.text();
  const json = text ? safeJson(text) : { data: undefined };
  if (!res.ok) {
    const err = new Error((json as any)?.error?.message ?? `Request failed (${res.status})`) as ApiError;
    err.status = res.status;
    err.code = (json as any)?.error?.code;
    throw err;
  }
  return json as { data: T; meta?: any };
}

const PREVIEWABLE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'application/pdf',
  'text/plain',
]);

/**
 * Fetches an authenticated attachment as a binary Blob using the current Bearer
 * access token (with single-flight 401 refresh), then previews safe media inline
 * or triggers a browser download and revokes the temporary Blob URL.
 */
export async function downloadProjectFile(opts: {
  projectId: string;
  fileId: string;
  filename: string;
  mimeType?: string;
}): Promise<void> {
  const canPreview = Boolean(opts.mimeType && PREVIEWABLE_MIME.has(opts.mimeType));
  const previewWin = canPreview ? window.open('about:blank', '_blank') : null;
  if (previewWin) {
    previewWin.opener = null;
  }

  const url = `${API_URL}/api/projects/${opts.projectId}/files/${opts.fileId}/download?stream=1`;
  const makeHeaders = (token: string | null): Record<string, string> =>
    token ? { Authorization: `Bearer ${token}` } : {};

  try {
    let res = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      headers: makeHeaders(useAuth.getState().accessToken),
    });

    if (res.status === 401) {
      const newToken = await refreshAccessToken();
      if (newToken) {
        res = await fetch(url, {
          method: 'GET',
          credentials: 'include',
          headers: makeHeaders(newToken),
        });
      } else {
        useAuth.getState().clear();
        const err = new Error('Your session has expired. Please log in again.') as ApiError;
        err.status = 401;
        err.code = 'UNAUTHORIZED';
        throw err;
      }
    }

    if (!res.ok) {
      const text = await res.text();
      const data = text ? safeJson(text) : undefined;
      const err = new Error(
        (data as any)?.error?.message ?? `Failed to download file (${res.status})`,
      ) as ApiError;
      err.status = res.status;
      err.code = (data as any)?.error?.code;
      throw err;
    }

    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);

    if (previewWin && !previewWin.closed) {
      previewWin.location.replace(blobUrl);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
      return;
    }

    const anchor = document.createElement('a');
    anchor.href = blobUrl;
    anchor.download = opts.filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);
  } catch (err) {
    if (previewWin && !previewWin.closed) {
      previewWin.close();
    }
    throw err;
  }
}

function safeJson(text: string): unknown {
  try { return JSON.parse(text); } catch { return undefined; }
}

/**
 * Uploads a file with progress reporting using XHR (fetch can't report upload progress).
 */
export function uploadWithProgress(
  path: string,
  form: FormData,
  onProgress?: (pct: number) => void,
): Promise<any> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_URL}${path}`);
    xhr.withCredentials = true;
    const token = useAuth.getState().accessToken;
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      const data = xhr.responseText ? safeJson(xhr.responseText) : undefined;
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve((data as any)?.data ?? data);
      } else {
        const err = new Error((data as any)?.error?.message ?? `Upload failed (${xhr.status})`);
        (err as any).status = xhr.status;
        (err as any).code = (data as any)?.error?.code;
        reject(err);
      }
    };
    xhr.onerror = () => reject(new Error('Network error during upload'));
    xhr.send(form);
  });
}
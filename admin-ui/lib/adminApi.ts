type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

function getAdminToken(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    const t = window.localStorage.getItem('admin_token');
    return t && t.trim() ? t : null;
  } catch {
    return null;
  }
}

export class AdminApiError extends Error {
  status: number;
  bodyText?: string;

  constructor(message: string, status: number, bodyText?: string) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.bodyText = bodyText;
  }
}

export async function adminFetchJson<T = JsonValue>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const token = getAdminToken();

  const headers = new Headers(init.headers || undefined);
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  if (!headers.has('Content-Type') && init.body) headers.set('Content-Type', 'application/json');
  if (token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(path, {
    ...init,
    headers,
  });

  if (!res.ok) {
    // If token is missing/expired, force user to login.
    if ((res.status === 401 || res.status === 403) && typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem('admin_token');
      } catch {
        // ignore
      }
      try {
        if (!window.location.pathname.startsWith('/login')) {
          window.location.href = '/login';
        }
      } catch {
        // ignore
      }
    }

    let bodyText: string | undefined;
    try {
      bodyText = await res.text();
    } catch {
      // ignore
    }

    throw new AdminApiError(`Request failed: ${res.status} ${res.statusText}`, res.status, bodyText);
  }

  return (await res.json()) as T;
}

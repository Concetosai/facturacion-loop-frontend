import type { CompanyFiscalProfile, UserProfile } from '../types/portal';

const TOKEN_KEY = 'facturacionloop_api_token_v1';
const EMPRESA_KEY = 'facturacionloop_empresa_id_v1';

const configuredBase = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
export const API_BASE_URL = (configuredBase && configuredBase.length > 0
  ? configuredBase
  : 'https://facturacion.teclingoingles.com/api'
).replace(/\/$/, '');

const configuredDataMode = (import.meta.env.VITE_DATA_MODE as string | undefined)
  ?.trim()
  .toLowerCase();
export const DATA_MODE: 'local' | 'laravel' =
  configuredDataMode === 'laravel' ? 'laravel' : 'local';

export function isLocalDataMode(): boolean {
  return DATA_MODE === 'local';
}

export class ApiError extends Error {
  readonly status: number;
  readonly payload: unknown;

  constructor(message: string, status: number, payload: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

export function getToken(): string | null {
  try {
    const stored = localStorage.getItem(TOKEN_KEY);
    if (stored) return stored;
    const devToken = (import.meta.env.VITE_DEV_TOKEN as string | undefined)?.trim();
    return devToken || null;
  } catch {
    const devToken = (import.meta.env.VITE_DEV_TOKEN as string | undefined)?.trim();
    return devToken || null;
  }
}

export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Ignore storage restrictions.
  }
}

export function getEmpresaId(): string | null {
  try {
    return localStorage.getItem(EMPRESA_KEY);
  } catch {
    return null;
  }
}

export function setEmpresaId(empresaId: string | null) {
  try {
    if (empresaId) localStorage.setItem(EMPRESA_KEY, empresaId);
    else localStorage.removeItem(EMPRESA_KEY);
  } catch {
    // Ignore storage restrictions.
  }
}

export function isAuthenticated(): boolean {
  if (isLocalDataMode()) return true;
  return Boolean(getToken());
}

type RequestOptions = Omit<RequestInit, 'body'> & {
  body?: unknown;
  auth?: boolean;
  baseUrl?: string;
};

function joinApiUrl(baseUrl: string, path: string): string {
  const base = new URL(baseUrl);
  let basePath = base.pathname.replace(/(?:\/api){2,}$/i, '/api').replace(/\/+$/, '');
  let requestUrl = new URL(path, 'http://api-path.invalid');
  let requestPath = requestUrl.pathname;
  if (basePath.toLowerCase().endsWith('/api')) {
    requestPath = requestPath.replace(/^(?:\/api)+(?=\/|$)/i, '') || '/';
  }
  const pathname = `${basePath}${requestPath.startsWith('/') ? requestPath : `/${requestPath}`}`
    .replace(/\/{2,}/g, '/');
  const url = new URL(pathname || '/', base.origin);
  url.search = requestUrl.search;
  url.hash = requestUrl.hash;
  return url.toString();
}

function extractMessage(payload: unknown, fallback: string): string {
  if (typeof payload === 'string' && payload.trim() !== '') return payload;
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    if (typeof record.message === 'string' && record.message.trim() !== '') {
      return record.message;
    }
    if (typeof record.error === 'string' && record.error.trim() !== '') {
      return record.error;
    }
    if (record.errors && typeof record.errors === 'object') {
      const first = Object.values(record.errors as Record<string, unknown>)[0];
      if (Array.isArray(first) && typeof first[0] === 'string') return first[0];
      if (typeof first === 'string') return first;
    }
  }
  return fallback;
}

export async function apiFetch(path: string, options: RequestOptions = {}): Promise<Response> {
  const { body, auth = true, headers, baseUrl = API_BASE_URL, ...rest } = options;

  // 🔥 FORZAMOS LOCALHOST SIEMPRE PARA EVITAR CORS CON EL BACKEND DE PRODUCCIÓN
  let effectiveBaseUrl = baseUrl;
  if (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
    effectiveBaseUrl = `${window.location.origin}/api`;
  }

  const finalHeaders = new Headers(headers);
  finalHeaders.set('Accept', 'application/json');
  if (body !== undefined && !(body instanceof FormData)) {
    finalHeaders.set('Content-Type', 'application/json');
  }
  if (auth) {
    const token = getToken();
    if (token) finalHeaders.set('Authorization', `Bearer ${token}`);
    const empresaId = getEmpresaId();
    if (empresaId) finalHeaders.set('X-Empresa-Id', empresaId);
  }
  const response = await fetch(joinApiUrl(effectiveBaseUrl, path), {
    ...rest,
    headers: finalHeaders,
    body:
      body === undefined || body instanceof FormData
        ? (body as BodyInit | undefined)
        : JSON.stringify(body),
  });
  if (response.status === 401) {
    setToken(null);
  }
  return response;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await apiFetch(path, options);
  if (response.status === 204) {
    return undefined as T;
  }
  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = text;
    }
  }
  if (!response.ok) {
    throw new ApiError(
      extractMessage(payload, `Error ${response.status} al comunicarse con el servidor.`),
      response.status,
      payload,
    );
  }
  return payload as T;
}

export function localApiRequest<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const baseUrl = typeof window === 'undefined' ? 'http://localhost:3002' : window.location.origin;
  return apiRequest<T>(path, { ...options, baseUrl });
}

export function portalRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (isLocalDataMode()) {
    const localPath = path.startsWith('/api') ? path : `/api${path}`;
    return localApiRequest<T>(localPath, options);
  }
  return apiRequest<T>(path, options);
}

export interface GoogleAuthResponse {
  token: string;
  user: UserProfile;
  company: CompanyFiscalProfile;
  companies: CompanyFiscalProfile[];
}

export async function loginWithGoogle(credential: string): Promise<GoogleAuthResponse> {
  // =====================================================================
  // ⚠️ MOCK TEMPORAL PARA DESARROLLO LOCAL (EVITA CORS CON EL BACKEND)
  // =====================================================================
  console.log("🔐 Login con Google simulado. Token recibido:", credential?.substring(0, 20) + "...");
  
  // Simulamos la respuesta que normalmente daría Laravel
  const mockResponse: GoogleAuthResponse = {
    token: 'dev-token-fake-123456789',
    user: {
      id: 'user-mock-001',
      name: 'Rodrigo (Dev)',
      email: 'rodhdz@teclingo-server',
      initials: 'RD',
    } as UserProfile,
    company: {
      id: 'company-mock-001',
      nombreComercial: 'Empresa de Prueba Local',
      rfc: 'XAXX010101000',
    } as CompanyFiscalProfile,
    companies: [
      {
        id: 'company-mock-001',
        nombreComercial: 'Empresa de Prueba Local',
        rfc: 'XAXX010101000',
      } as CompanyFiscalProfile
    ],
  };

  // Simulamos un pequeño delay para que se vea real
  await new Promise(resolve => setTimeout(resolve, 800));

  // Guardamos el token falso en localStorage para que la app crea que estamos logueados
  setToken(mockResponse.token);
  setEmpresaId(mockResponse.company.id);

  return mockResponse;
  // =====================================================================
}

export async function logout(): Promise<void> {
  try {
    // Comentamos la petición real al backend para evitar errores en local
    // await apiRequest<{ ok: boolean }>('/auth/logout', { method: 'POST' });
  } catch {
    // Sign out locally even if the server token was already revoked.
  } finally {
    setToken(null);
    setEmpresaId(null);
  }
}

export async function fetchCompanies(): Promise<CompanyFiscalProfile[]> {
  const result = await portalRequest<{ companies: CompanyFiscalProfile[] }>('/companies');
  return result.companies ?? [];
}

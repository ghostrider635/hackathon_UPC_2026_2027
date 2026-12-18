import axios, { AxiosHeaders, type AxiosError, type AxiosInstance } from 'axios';
import { AppError, type AppErrorKind } from '@/core/domain';
import { authEvents } from './auth-events';
import { env } from './env';
import { logger } from './logger';
import { getDeviceId, tokenStore } from './token-store';

interface ApiErrorBody {
  detail?: unknown;
  message?: unknown;
  error_code?: unknown;
  code?: unknown;
}

function readMessage(body: ApiErrorBody | undefined): string | undefined {
  const candidate = body?.message ?? body?.detail;
  if (typeof candidate === 'string') return candidate;
  if (candidate && typeof candidate === 'object' && 'message' in candidate) {
    const nested = (candidate as { message?: unknown }).message;
    if (typeof nested === 'string') return nested;
  }
  return undefined;
}

function readCode(body: ApiErrorBody | undefined): string | undefined {
  const candidate = body?.error_code ?? body?.code;
  if (typeof candidate === 'string') return candidate;
  if (body?.detail && typeof body.detail === 'object' && 'code' in body.detail) {
    const nested = (body.detail as { code?: unknown }).code;
    if (typeof nested === 'string') return nested;
  }
  return undefined;
}

/** Convertit une erreur Axios en AppError (401, 403, 429, 5xx, timeout, réseau). */
export function toAppError(error: AxiosError<ApiErrorBody>): AppError {
  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
    return new AppError('TIMEOUT', "Le serveur bancaire n'a pas répondu à temps.");
  }
  if (!error.response) {
    return new AppError('NETWORK', 'Serveur bancaire injoignable. Vérifiez la connexion réseau.');
  }
  const { status, data, headers } = error.response;
  const message = readMessage(data);
  const code = readCode(data);
  const retryHeader = Number((headers as Record<string, unknown>)['retry-after']);
  const retryAfterSeconds = Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : undefined;

  let kind: AppErrorKind;
  if (status === 401) {
    kind =
      code === 'SESSION_REVOKED'
        ? 'SESSION_REVOKED'
        : code === 'SESSION_EXPIRED'
          ? 'SESSION_EXPIRED'
          : 'UNAUTHORIZED';
  } else if (status === 403) kind = 'FORBIDDEN';
  else if (status === 404) kind = 'NOT_FOUND';
  else if (status === 409) kind = 'CONFLICT';
  else if (status === 422) kind = 'VALIDATION';
  else if (status === 429) kind = 'RATE_LIMITED';
  else if (status >= 500) kind = 'SERVER';
  else kind = 'BUSINESS';

  return new AppError(kind, message ?? '', { code, retryAfterSeconds });
}

export function createHttpClient(): AxiosInstance {
  const client = axios.create({
    baseURL: env.apiBaseUrl,
    timeout: env.apiTimeoutMs,
    headers: { 'Content-Type': 'application/json' },
  });

  client.interceptors.request.use((config) => {
    const headers = AxiosHeaders.from(config.headers);
    const token = tokenStore.get();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    headers.set('X-Device-Id', getDeviceId());
    config.headers = headers;
    return config;
  });

  client.interceptors.response.use(
    (response) => response,
    (error: AxiosError<ApiErrorBody>) => {
      const appError = toAppError(error);
      const isLogin = error.config?.url?.includes('/api/auth/login') ?? false;
      if (
        !isLogin &&
        (appError.kind === 'UNAUTHORIZED' ||
          appError.kind === 'SESSION_REVOKED' ||
          appError.kind === 'SESSION_EXPIRED')
      ) {
        tokenStore.clear();
        authEvents.emitFailure(appError.kind);
      }
      if (appError.kind === 'SERVER' || appError.kind === 'NETWORK' || appError.kind === 'TIMEOUT') {
        logger.warn('Erreur HTTP', { kind: appError.kind, url: error.config?.url });
      }
      return Promise.reject(appError);
    },
  );
  return client;
}

let instance: AxiosInstance | null = null;

/** Client HTTP partagé (créé paresseusement : inutilisé en mode mocks). */
export function http(): AxiosInstance {
  instance ??= createHttpClient();
  return instance;
}

import axios, { AxiosHeaders } from 'axios';

export interface BunqErrorDescription {
  error_description?: string;
  error_description_translated?: string;
}

export interface BunqErrorResponse {
  Error: BunqErrorDescription[];
}

interface BunqErrorContext {
  userId?: number;
  gameId?: number;
  paymentRequestId?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function errorDescriptions(data: unknown): string[] {
  const errors = Array.isArray(data) ? data : isRecord(data) ? data.Error : undefined;
  if (!Array.isArray(errors)) return [];

  return errors.flatMap((error: unknown) => {
    if (!isRecord(error)) return [];
    return [error.error_description, error.error_description_translated]
      .filter((description): description is string => typeof description === 'string' && description.length > 0);
  });
}

/**
 * One searchable JSON line per failure. Never serialize an Axios error/config,
 * arbitrary response bodies, or request headers: they can contain bank credentials.
 */
export function logBunqError(operation: string, error: unknown, context: BunqErrorContext = {}): void {
  const httpError = axios.isAxiosError<unknown>(error) ? error : undefined;
  const config = httpError?.config;
  const response = httpError?.response;
  const requestHeaders = AxiosHeaders.from(config?.headers);

  // Bunq may echo an invalid value in its error description. Redact credentials
  // from the request as well as excluding their fields from the log entirely.
  const secrets: string[] = [];
  for (const header of ['X-Bunq-Client-Authentication', 'X-Bunq-Client-Signature', 'Authorization']) {
    const value = requestHeaders.get(header);
    if (typeof value === 'string' && value) secrets.push(value);
  }
  let requestData: unknown = config?.data;
  if (typeof requestData === 'string') {
    try { requestData = JSON.parse(requestData); } catch { requestData = undefined; }
  }
  if (isRecord(requestData)) {
    for (const field of ['secret', 'password', 'apiKey', 'privateKey', 'sessionToken', 'installationToken']) {
      const value = requestData[field];
      if (typeof value === 'string' && value) secrets.push(value);
    }
  }
  const redact = (value: string): string => {
    for (const secret of secrets) value = value.split(secret).join('[REDACTED]');
    return value.slice(0, 2048);
  };
  const header = (name: string): string | undefined => {
    const value = Object.entries(response?.headers ?? {})
      .find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1] ?? requestHeaders.get(name);
    return typeof value === 'string' ? redact(value) : undefined;
  };

  // Keep the endpoint, stripping URL credentials, query strings, and fragments.
  let path: string | undefined;
  if (config?.url) {
    try { path = redact(new URL(config.url, 'https://bunq.invalid').pathname); } catch { /* Omit malformed URLs. */ }
  }

  console.error(JSON.stringify({
    event: 'bunq.error',
    operation,
    ...context,
    method: config?.method?.toUpperCase(),
    path,
    status: response?.status,
    code: httpError?.code,
    message: redact(error instanceof Error ? error.message : 'Unknown error'),
    bunqErrors: [...new Set(errorDescriptions(response?.data).map(redact))],
    requestId: header('X-Bunq-Client-Request-Id'),
    responseId: header('X-Bunq-Client-Response-Id'),
    hasResponse: response !== undefined,
  }));
}

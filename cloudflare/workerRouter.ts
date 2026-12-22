import type { Actor } from '../shared/contracts.js';
import { DEFAULT_PRODUCTION_CORS_ORIGINS } from '../server/src/config.js';
import type { AuthenticatedUser } from '../server/src/middleware/auth.js';

type JsonSchema = Record<string, unknown>;
type WorkerRequest = {
  method: string;
  url: string;
  headers: Record<string, string | string[] | undefined>;
  params: Record<string, string>;
  query: Record<string, unknown>;
  body?: unknown;
  actor?: Actor;
  user?: AuthenticatedUser;
  log: { error: (...args: unknown[]) => void };
};
type WorkerReply = {
  sent: boolean;
  statusCode: number;
  code(status: number): WorkerReply;
  header(name: string, value: string | number): WorkerReply;
  send(value?: unknown): WorkerReply;
};
type Hook = (request: WorkerRequest, reply: WorkerReply) => void | Promise<void>;
type Handler = (request: WorkerRequest, reply: WorkerReply) => unknown | Promise<unknown>;
type RouteOptions = { preHandler?: Hook | Hook[]; schema?: Record<string, JsonSchema> };

type RegisteredRoute = {
  method: string;
  path: string;
  pattern: RegExp;
  params: string[];
  options: RouteOptions;
  handler: Handler;
  specificity: number;
};

class Reply implements WorkerReply {
  sent = false;
  statusCode = 200;
  readonly headers = new Headers();
  payload: unknown;

  code(status: number): this { this.statusCode = status; return this; }
  header(name: string, value: string | number): this { this.headers.set(name, String(value)); return this; }
  send(value?: unknown): this { this.payload = value; this.sent = true; return this; }
}

function compilePath(path: string): { pattern: RegExp; params: string[]; specificity: number } {
  const names: string[] = [];
  let specificity = 0;
  const parts = path.split('/').map((part) => {
    if (part.startsWith(':')) {
      names.push(part.slice(1));
      return '([^/]+)';
    }
    if (part === '*') { names.push('wildcard'); return '(.*)'; }
    if (part) specificity += 1;
    return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  });
  return { pattern: new RegExp(`^${parts.join('/')}/?$`), params: names, specificity };
}

function coerceType(type: unknown, value: unknown): unknown {
  if (type === 'array' && !Array.isArray(value)) return [value];
  if ((type === 'integer' || type === 'number') && typeof value === 'string' && value.trim()) {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  if (type === 'boolean' && (value === 'true' || value === 'false')) return value === 'true';
  if (type === 'string' && typeof value === 'number') return String(value);
  return value;
}

function matchesFormat(format: unknown, value: string): boolean {
  if (format === 'uuid') return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
  if (format === 'date-time') return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value) && Number.isFinite(Date.parse(value));
  if (format === 'date') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }
  if (format === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  return true;
}

function schemaErrors(schema: JsonSchema, original: unknown, path: string): string[] {
  if (original === undefined) {
    return Array.isArray(schema.required) ? schema.required.filter((key): key is string => typeof key === 'string').map((key) => `${path}.${key} is required`) : [];
  }
  if (Array.isArray(schema.anyOf)) {
    return schema.anyOf.some((candidate) => schemaErrors(candidate as JsonSchema, original, path).length === 0) ? [] : [`${path} is invalid`];
  }
  if (Array.isArray(schema.oneOf)) {
    const matches = schema.oneOf.filter((candidate) => schemaErrors(candidate as JsonSchema, original, path).length === 0).length;
    return matches === 1 ? [] : [`${path} is invalid`];
  }

  const type = schema.type;
  const value = coerceType(type, original);
  if (value === undefined && schema.nullable !== true) return [];
  const errors: string[] = [];
  const allowedTypes = Array.isArray(type) ? type : [type];
  const actualType = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value === 'number' ? (Number.isInteger(value) ? 'integer' : 'number') : typeof value;
  if (type !== undefined && !allowedTypes.includes(actualType) && !(actualType === 'integer' && allowedTypes.includes('number'))) errors.push(`${path} has an invalid type`);

  if (schema.enum && Array.isArray(schema.enum) && !schema.enum.some((item) => item === value)) errors.push(`${path} is not an allowed value`);
  if (schema.const !== undefined && schema.const !== value) errors.push(`${path} is not an allowed value`);

  if (typeof value === 'string') {
    if (typeof schema.minLength === 'number' && value.length < schema.minLength) errors.push(`${path} is too short`);
    if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) errors.push(`${path} is too long`);
    if (typeof schema.pattern === 'string' && !new RegExp(schema.pattern).test(value)) errors.push(`${path} has an invalid format`);
    if (typeof schema.format === 'string' && !matchesFormat(schema.format, value)) errors.push(`${path} has an invalid format`);
  }
  if (typeof value === 'number') {
    if (typeof schema.minimum === 'number' && value < schema.minimum) errors.push(`${path} is below the minimum`);
    if (typeof schema.maximum === 'number' && value > schema.maximum) errors.push(`${path} is above the maximum`);
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) errors.push(`${path} has too few items`);
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) errors.push(`${path} has too many items`);
    if (schema.items && typeof schema.items === 'object') value.forEach((item, index) => errors.push(...schemaErrors(schema.items as JsonSchema, item, `${path}[${index}]`)));
  }
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const properties = (schema.properties && typeof schema.properties === 'object' ? schema.properties : {}) as Record<string, JsonSchema>;
    const required = Array.isArray(schema.required) ? schema.required : [];
    for (const key of required) if (typeof key === 'string' && record[key] === undefined) errors.push(`${path}.${key} is required`);
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(record)) if (!(key in properties)) delete record[key];
    }
    for (const [key, propertySchema] of Object.entries(properties)) {
      if (record[key] !== undefined) {
        const coerced = coerceType(propertySchema.type, record[key]);
        if (coerced !== record[key]) record[key] = coerced;
        errors.push(...schemaErrors(propertySchema, record[key], `${path}.${key}`));
      }
    }
  }
  return errors;
}

function parseQuery(url: URL): Record<string, unknown> {
  const query: Record<string, unknown> = {};
  for (const [key, value] of url.searchParams) {
    const prior = query[key];
    query[key] = prior === undefined ? value : Array.isArray(prior) ? [...prior, value] : [prior, value];
  }
  return query;
}

async function parseBody(request: Request): Promise<unknown> {
  if (request.method === 'GET' || request.method === 'HEAD' || request.method === 'DELETE' && !request.headers.get('content-length')) return undefined;
  if (!request.body) return undefined;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 1_048_576) { await reader.cancel(); throw Object.assign(new Error('Request body too large'), { statusCode: 413, code: 'PAYLOAD_TOO_LARGE' }); }
    chunks.push(value);
  }
  const joined = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { joined.set(chunk, offset); offset += chunk.byteLength; }
  const text = new TextDecoder().decode(joined);
  if (!text) return undefined;
  const contentType = request.headers.get('content-type')?.toLowerCase() ?? '';
  if (contentType.includes('application/x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(text));
  try { return JSON.parse(text) as unknown; }
  catch { throw Object.assign(new Error('Request body must contain valid JSON'), { statusCode: 400, code: 'FST_ERR_CTP_INVALID_JSON_BODY' }); }
}

export class WorkerRouter {
  private readonly routes: RegisteredRoute[] = [];
  private readonly hooks: Hook[] = [];
  private errorHandler?: (error: unknown, request: WorkerRequest, reply: WorkerReply) => unknown;
  private readonly buckets = new Map<string, { startedAt: number; count: number }>();

  addHook(name: string, hook: Hook): void { if (name === 'onRequest') this.hooks.push(hook); }
  setErrorHandler(handler: (error: unknown, request: WorkerRequest, reply: WorkerReply) => unknown): void { this.errorHandler = handler; }
  get(path: string, options: RouteOptions | Handler, handler?: Handler): void { this.addRoute('GET', path, options, handler); }
  post(path: string, options: RouteOptions | Handler, handler?: Handler): void { this.addRoute('POST', path, options, handler); }
  patch(path: string, options: RouteOptions | Handler, handler?: Handler): void { this.addRoute('PATCH', path, options, handler); }
  delete(path: string, options: RouteOptions | Handler, handler?: Handler): void { this.addRoute('DELETE', path, options, handler); }

  private addRoute(method: string, path: string, optionsOrHandler: RouteOptions | Handler, maybeHandler?: Handler): void {
    const options = typeof optionsOrHandler === 'function' ? {} : optionsOrHandler;
    const handler = typeof optionsOrHandler === 'function' ? optionsOrHandler : maybeHandler;
    if (!handler) throw new Error(`Missing handler for ${method} ${path}`);
    const compiled = compilePath(path);
    this.routes.push({ method, path, pattern: compiled.pattern, params: compiled.params, options, handler, specificity: compiled.specificity });
    this.routes.sort((a, b) => b.specificity - a.specificity);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const headers: Record<string, string | string[] | undefined> = {};
    request.headers.forEach((value, key) => { headers[key.toLowerCase()] = value; });
    const reply = new Reply();
    const query = parseQuery(url);
    const requestObject: WorkerRequest = {
      method: request.method,
      url: `${url.pathname}${url.search}`,
      headers,
      params: {},
      query,
      log: { error: (...args) => console.error('API request error', ...args.map((value) => typeof value === 'string' ? value : '[details omitted]')) },
    };
    try {
      const cors = this.applyCors(request, reply, url.origin);
      if (cors) return cors;
      const rateLimited = this.applyRateLimit(request, reply);
      if (rateLimited) return rateLimited;
      for (const hook of this.hooks) {
        await hook(requestObject, reply);
        if (reply.sent) return this.response(reply, request, requestObject);
      }
      requestObject.body = await parseBody(request);

      const route = this.routes.find((candidate) => candidate.method === request.method && candidate.pattern.test(url.pathname));
      if (!route) return this.json({ ok: false, error: { code: 'NOT_FOUND', message: 'Route not found' } }, 404, reply, request, requestObject);
      const match = route.pattern.exec(url.pathname)!;
      requestObject.params = Object.fromEntries(route.params.map((name, index) => [name, decodeURIComponent(match[index + 1])]));

      const schema = route.options.schema ?? {};
      for (const [part, value] of Object.entries({ params: requestObject.params, querystring: requestObject.query, body: requestObject.body })) {
        const partSchema = schema[part] ?? (part === 'querystring' ? schema.query : undefined);
        if (partSchema) {
          const errors = schemaErrors(partSchema, value, part);
          if (errors.length) return this.json({ ok: false, error: { code: 'INVALID_REQUEST', message: 'Request validation failed' }, details: errors.slice(0, 8) }, 400, reply, request, requestObject);
        }
      }

      const preHandlers = Array.isArray(route.options.preHandler) ? route.options.preHandler : route.options.preHandler ? [route.options.preHandler] : [];
      for (const preHandler of preHandlers) {
        await preHandler(requestObject, reply);
        if (reply.sent) return this.response(reply, request, requestObject);
      }
      const result = await route.handler(requestObject, reply);
      if (reply.sent) return this.response(reply, request, requestObject);
      if (result instanceof Response) return this.withSecurityHeaders(result, request, requestObject);
      return this.json(result ?? null, reply.statusCode, reply, request, requestObject);
    } catch (error) {
      if (this.errorHandler) {
        try {
          await this.errorHandler(error, requestObject, reply);
          if (reply.sent) return this.response(reply, request, requestObject);
        } catch { /* use the safe generic error below */ }
      }
      const candidate = error as { statusCode?: number; code?: string; message?: string };
      const status = candidate.statusCode && candidate.statusCode >= 400 ? candidate.statusCode : 500;
      const errorCode = status === 500 ? 'INTERNAL_ERROR' : (candidate.code ?? 'REQUEST_ERROR');
      const message = status === 500 ? 'Internal server error' : (candidate.message ?? 'Request failed');
      return this.json({ ok: false, error: { code: errorCode, message }, correlationId: requestObject.headers['x-correlation-id'] }, status, reply, request, requestObject);
    }
  }

  private applyCors(request: Request, reply: Reply, requestOrigin: string): Response | undefined {
    const origin = request.headers.get('origin');
    const configured = (process.env.CORS_ORIGINS ?? '').split(',').map((value) => value.trim()).filter(Boolean);
    const allowed = new Set([...DEFAULT_PRODUCTION_CORS_ORIGINS, ...configured, requestOrigin]);
    if (origin && allowed.has(origin)) {
      reply.header('access-control-allow-origin', origin);
      reply.header('vary', 'Origin');
      reply.header('access-control-allow-credentials', 'true');
    } else if (origin) {
      return this.json({ ok: false, error: { code: 'CORS_ORIGIN_DENIED', message: 'Origin is not allowed' } }, 403, reply, request);
    }
    if (request.method === 'OPTIONS') {
      reply.header('access-control-allow-methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      reply.header('access-control-allow-headers', 'authorization, content-type, x-correlation-id');
      reply.code(204).send();
      return this.response(reply, request);
    }
    return undefined;
  }

  private applyRateLimit(request: Request, reply: Reply): Response | undefined {
    const now = Date.now();
    const key = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
    let bucket = this.buckets.get(key);
    if (!bucket || now - bucket.startedAt >= 60_000) { bucket = { startedAt: now, count: 0 }; this.buckets.set(key, bucket); }
    bucket.count += 1;
    reply.header('x-ratelimit-limit', '60');
    reply.header('x-ratelimit-remaining', String(Math.max(0, 60 - bucket.count)));
    if (this.buckets.size > 5000) for (const [storedKey, entry] of this.buckets) if (now - entry.startedAt >= 60_000) this.buckets.delete(storedKey);
    if (bucket.count <= 60) return undefined;
    reply.header('retry-after', String(Math.max(1, Math.ceil((60_000 - (now - bucket.startedAt)) / 1000))));
    return this.json({ ok: false, error: { code: 'RATE_LIMITED', message: 'Too many requests' } }, 429, reply, request);
  }

  private response(reply: Reply, request: Request, requestObject?: WorkerRequest): Response {
    return this.json(reply.payload, reply.statusCode, reply, request, requestObject);
  }

  private json(value: unknown, status: number, reply: Reply, request: Request, requestObject?: WorkerRequest): Response {
    const body = status === 204 || status === 304 ? null : JSON.stringify(value);
    if (body !== null) reply.header('content-type', 'application/json; charset=utf-8');
    const response = new Response(body, { status, headers: reply.headers });
    return this.withSecurityHeaders(response, request, requestObject);
  }

  private withSecurityHeaders(response: Response, request: Request, requestObject?: WorkerRequest): Response {
    const headers = new Headers(response.headers);
    headers.set('x-content-type-options', 'nosniff');
    headers.set('referrer-policy', 'strict-origin-when-cross-origin');
    headers.set('x-frame-options', 'SAMEORIGIN');
    headers.set('strict-transport-security', 'max-age=31536000; includeSubDomains; preload');
    headers.set('cache-control', 'no-store');
    const correlationId = requestObject?.headers['x-correlation-id'];
    if (typeof correlationId === 'string') headers.set('x-correlation-id', correlationId);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
}

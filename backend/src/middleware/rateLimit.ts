import { isIPv4, isIPv6 } from 'node:net';
import type { Request } from 'express';
import rateLimit, { type RateLimitRequestHandler } from 'express-rate-limit';
import { env } from '../config/env';
import { RedisRateLimitStore } from './redisRateLimitStore';

export const RATE_LIMIT_PREFIXES = {
  AUTH: 'taskora:v1:rl:auth:',
  INVITE: 'taskora:v1:rl:invite:',
  UPLOAD: 'taskora:v1:rl:upload:',
  GLOBAL: 'taskora:v1:rl:global:',
} as const;

export interface LimiterFactoryOptions {
  windowMs?: number;
  max?: number;
  prefix?: string;
  skip?: () => boolean;
}

function parseIpv6Hextets(ip: string): number[] | null {
  const doubleColonParts = ip.split('::');
  if (doubleColonParts.length > 2) return null;

  const parseSegmentList = (segmentStr: string): number[] | null => {
    if (!segmentStr) return [];
    const parts = segmentStr.split(':');
    const out: number[] = [];

    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i]!;
      if (part.includes('.')) {
        // Embedded IPv4 suffix is only valid as the final element.
        if (i !== parts.length - 1 || !isIPv4(part)) return null;
        const octets = part.split('.').map(Number);
        out.push((octets[0]! << 8) | octets[1]!, (octets[2]! << 8) | octets[3]!);
      } else {
        if (!/^[0-9a-fA-F]{1,4}$/.test(part)) return null;
        out.push(Number.parseInt(part, 16));
      }
    }
    return out;
  };

  if (doubleColonParts.length === 1) {
    const groups = parseSegmentList(doubleColonParts[0]!);
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parseSegmentList(doubleColonParts[0]!);
  const right = parseSegmentList(doubleColonParts[1]!);
  if (!left || !right) return null;

  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;

  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function formatCanonicalIpv6(hextets: number[]): string {
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;

  for (let i = 0; i < 8; i += 1) {
    if (hextets[i] === 0) {
      if (curStart === -1) {
        curStart = i;
        curLen = 1;
      } else {
        curLen += 1;
      }
      if (curLen > bestLen) {
        bestStart = curStart;
        bestLen = curLen;
      }
    } else {
      curStart = -1;
      curLen = 0;
    }
  }

  if (bestLen < 2) {
    return hextets.map((h) => h.toString(16)).join(':');
  }

  const left = hextets
    .slice(0, bestStart)
    .map((h) => h.toString(16))
    .join(':');
  const right = hextets
    .slice(bestStart + bestLen)
    .map((h) => h.toString(16))
    .join(':');
  return `${left}::${right}`;
}

/**
 * Normalizes IPv4, IPv4-mapped IPv6 (both dotted and hex forms), and IPv6 addresses
 * using node:net validation and RFC 5952 /56 subnet grouping for IPv6.
 */
export function normalizeClientIp(rawIp: string | undefined): string {
  if (typeof rawIp !== 'string') return 'unknown';
  let candidate = rawIp.trim();
  if (!candidate) return 'unknown';

  const zoneIdx = candidate.indexOf('%');
  if (zoneIdx > 0 && zoneIdx < candidate.length - 1) {
    const zoneSuffix = candidate.slice(zoneIdx + 1);
    if (/^[a-zA-Z0-9._-]+$/.test(zoneSuffix)) {
      candidate = candidate.slice(0, zoneIdx);
    }
  }

  if (isIPv4(candidate)) {
    return candidate.split('.').map(Number).join('.');
  }

  if (!isIPv6(candidate)) {
    return 'unknown';
  }

  const hextets = parseIpv6Hextets(candidate);
  if (!hextets) return 'unknown';

  // Unwrap ::ffff:0:0/96 (IPv4-mapped IPv6) in compressed, expanded, dotted, or hex form.
  if (
    hextets[0] === 0 &&
    hextets[1] === 0 &&
    hextets[2] === 0 &&
    hextets[3] === 0 &&
    hextets[4] === 0 &&
    hextets[5] === 0xffff
  ) {
    return `${(hextets[6]! >> 8) & 0xff}.${hextets[6]! & 0xff}.${(hextets[7]! >> 8) & 0xff}.${hextets[7]! & 0xff}`;
  }

  const masked = [
    hextets[0]!,
    hextets[1]!,
    hextets[2]!,
    hextets[3]! & 0xff00,
    0,
    0,
    0,
    0,
  ];
  return `${formatCanonicalIpv6(masked)}/56`;
}

export function getClientIp(req: Request): string {
  const raw = req.ip || req.socket?.remoteAddress;
  return normalizeClientIp(raw);
}

function getRouteScope(req: Request): string {
  const routePath = typeof req.route?.path === 'string' ? req.route.path : req.path;
  const normalizedBase = (req.baseUrl || '').replace(/\/[0-9a-fA-F]{24}(?=\/|$)/g, '/:id');
  return `${req.method.toUpperCase()}:${normalizedBase}${routePath}`;
}

function authenticatedOrIpKey(req: Request, scope: string): string {
  if (req.user?.id) {
    return `${scope}:u:${req.user.id}`;
  }
  return `${scope}:ip:${getClientIp(req)}`;
}

export function createAuthLimiter(opts: LimiterFactoryOptions = {}): RateLimitRequestHandler {
  return rateLimit({
    windowMs: opts.windowMs ?? env.RATE_LIMIT_AUTH_WINDOW_MS,
    max: opts.max ?? env.RATE_LIMIT_AUTH_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: new RedisRateLimitStore({ prefix: opts.prefix ?? RATE_LIMIT_PREFIXES.AUTH }),
    keyGenerator: (req) => `${getRouteScope(req)}:ip:${getClientIp(req)}`,
    message: {
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Too many auth attempts. Try again later.' },
    },
    skip: opts.skip ?? (() => env.isTest),
  });
}

export function createInviteLimiter(opts: LimiterFactoryOptions = {}): RateLimitRequestHandler {
  return rateLimit({
    windowMs: opts.windowMs ?? env.RATE_LIMIT_INVITE_WINDOW_MS,
    max: opts.max ?? env.RATE_LIMIT_INVITE_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: new RedisRateLimitStore({ prefix: opts.prefix ?? RATE_LIMIT_PREFIXES.INVITE }),
    keyGenerator: (req) => authenticatedOrIpKey(req, getRouteScope(req)),
    message: {
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many invitation requests. Please try again later.',
      },
    },
    skip: opts.skip ?? (() => env.isTest),
  });
}

export function createUploadLimiter(opts: LimiterFactoryOptions = {}): RateLimitRequestHandler {
  return rateLimit({
    windowMs: opts.windowMs ?? env.RATE_LIMIT_UPLOAD_WINDOW_MS,
    max: opts.max ?? env.RATE_LIMIT_UPLOAD_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: new RedisRateLimitStore({ prefix: opts.prefix ?? RATE_LIMIT_PREFIXES.UPLOAD }),
    keyGenerator: (req) => authenticatedOrIpKey(req, getRouteScope(req)),
    message: {
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many file uploads. Please try again later.',
      },
    },
    skip: opts.skip ?? (() => env.isTest),
  });
}

export function createGlobalLimiter(opts: LimiterFactoryOptions = {}): RateLimitRequestHandler {
  return rateLimit({
    windowMs: opts.windowMs ?? env.RATE_LIMIT_GLOBAL_WINDOW_MS,
    max: opts.max ?? env.RATE_LIMIT_GLOBAL_MAX,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    store: new RedisRateLimitStore({ prefix: opts.prefix ?? RATE_LIMIT_PREFIXES.GLOBAL }),
    keyGenerator: (req) => `ip:${getClientIp(req)}`,
    message: {
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Too many requests. Please slow down.' },
    },
    skip: opts.skip ?? (() => env.isTest),
  });
}

export const authLimiter = createAuthLimiter();
export const inviteLimiter = createInviteLimiter();
export const uploadLimiter = createUploadLimiter();
export const globalLimiter = createGlobalLimiter();

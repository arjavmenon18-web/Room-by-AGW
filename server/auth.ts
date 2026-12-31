/**
 * Server-Side Firebase ID Token Verification & Express Auth Middleware
 * Verifies RS256 signatures against Google's public securetoken X.509 certificates.
 * Requires no IAM permissions or firebase-admin service account keys.
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Request, Response, NextFunction } from 'express';

export interface VerifiedActor {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  avatar?: string;
}

export type TokenVerifier = (idToken: string) => Promise<VerifiedActor | null>;

interface CachedCerts {
  certs: Record<string, string>;
  expiresAt: number;
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: CachedCerts | null = null;

function readFirebaseProjectId(): string {
  if (process.env.FIREBASE_PROJECT_ID) {
    return process.env.FIREBASE_PROJECT_ID.trim();
  }
  try {
    const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw);
    return typeof parsed.projectId === 'string' ? parsed.projectId : '';
  } catch {
    return '';
  }
}

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  if (cachedCerts && cachedCerts.expiresAt > Date.now()) {
    return cachedCerts.certs;
  }
  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public certificates (${res.status})`);
  }
  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlSeconds = maxAgeMatch ? Math.min(Number(maxAgeMatch[1]), 21600) : 3600;
  cachedCerts = {
    certs,
    expiresAt: Date.now() + ttlSeconds * 1000,
  };
  return certs;
}

function base64UrlDecode(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedActor | null> {
  try {
    const projectId = readFirebaseProjectId();
    if (!projectId) return null;

    const parts = idToken.split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, signatureB64] = parts;

    const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;

    const certs = await getGooglePublicCerts();
    const certPem = certs[header.kid];
    if (!certPem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const sigBuf = base64UrlDecode(signatureB64);
    if (!verifier.verify(certPem, sigBuf)) return null;

    const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as Record<string, any>;
    const nowSec = Math.floor(Date.now() / 1000);
    const expectedIssuer = `https://securetoken.google.com/${projectId}`;

    if (payload.aud !== projectId) return null;
    if (payload.iss !== expectedIssuer) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
    if (typeof payload.sub !== 'string' || !payload.sub.trim()) return null;

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email.toLowerCase() : '',
      emailVerified: Boolean(payload.email_verified),
      displayName:
        typeof payload.name === 'string' && payload.name.trim()
          ? payload.name.trim()
          : (typeof payload.email === 'string' ? payload.email.split('@')[0] : 'User'),
      avatar: typeof payload.picture === 'string' ? payload.picture : undefined,
    };
  } catch {
    return null;
  }
}

export interface AuthedRequest extends Request {
  actor?: VerifiedActor;
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function createOptionalAuthMiddleware(verifier: TokenVerifier = verifyFirebaseIdToken) {
  return async (req: AuthedRequest, _res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    if (!token) {
      req.actor = undefined;
      return next();
    }
    try {
      const actor = await verifier(token);
      req.actor = actor || undefined;
    } catch {
      req.actor = undefined;
    }
    next();
  };
}

export function createRequireAuthMiddleware(verifier: TokenVerifier = verifyFirebaseIdToken) {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Authentication is required.',
      });
    }
    try {
      const actor = await verifier(token);
      if (!actor) {
        return res.status(401).json({
          success: false,
          code: 'INVALID_TOKEN',
          error: 'Invalid or expired sign-in token.',
        });
      }
      req.actor = actor;
      next();
    } catch {
      return res.status(401).json({
        success: false,
        code: 'AUTH_VERIFY_FAILED',
        error: 'Could not verify authentication token.',
      });
    }
  };
}

/**
 * Lightweight sliding-window rate limiter keyed by authenticated actor UID or client IP.
 */
export function createRateLimiter(maxRequests: number, windowMs: number) {
  const buckets = new Map<string, number[]>();
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const ip =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.socket.remoteAddress ||
      'unknown';
    const key = req.actor?.uid ? `uid:${req.actor.uid}` : `ip:${ip}`;
    const now = Date.now();
    const list = (buckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (list.length >= maxRequests) {
      return res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        error: 'Too many requests. Please try again shortly.',
      });
    }
    list.push(now);
    buckets.set(key, list);
    next();
  };
}


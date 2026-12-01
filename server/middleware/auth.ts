import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export interface VerifiedFirebaseUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
}

export interface AuthenticatedRequest extends Request {
  authUser?: VerifiedFirebaseUser;
}

let cachedProjectId: string | null = null;

export function getFirebaseProjectId(): string | null {
  if (cachedProjectId) return cachedProjectId;
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
    if (
      raw.projectId &&
      raw.projectId !== 'remixed-project-id' &&
      raw.projectId.trim().length > 0
    ) {
      cachedProjectId = raw.projectId.trim();
      return cachedProjectId;
    }
  } catch {
    return null;
  }
  return null;
}

function getFirebaseAdminApp(): App | null {
  const projectId = getFirebaseProjectId();
  if (!projectId) return null;
  return getApps().length > 0 ? getApp() : initializeApp({ projectId });
}

export async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'AUTH_REQUIRED',
      detail: 'Missing Authorization Bearer Firebase ID token.',
    });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({
      error: 'AUTH_REQUIRED',
      detail: 'Empty Bearer token.',
    });
    return;
  }

  const adminApp = getFirebaseAdminApp();
  if (!adminApp) {
    res.status(503).json({
      error: 'FIREBASE_NOT_CONFIGURED',
      detail: 'Firebase project configuration is missing or not provisioned.',
    });
    return;
  }

  try {
    const decoded = await getAuth(adminApp).verifyIdToken(token);
    if (decoded.email_verified !== true) {
      res.status(403).json({
        error: 'EMAIL_NOT_VERIFIED',
        detail: 'Verified email address is required for authenticated operations.',
      });
      return;
    }
    req.authUser = {
      uid: decoded.uid,
      email: decoded.email ?? null,
      emailVerified: Boolean(decoded.email_verified),
      name: typeof decoded.name === 'string' ? decoded.name : null,
    };
    next();
  } catch {
    res.status(401).json({
      error: 'INVALID_TOKEN',
      detail: 'Firebase ID token is invalid or expired. Please sign in again.',
    });
  }
}

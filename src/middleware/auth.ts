import type { NextFunction, Request, Response } from 'express';
import {
  parseCookieValue,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from '../../server/security.ts';
import {
  ensureSchoolSettings,
  findActiveUserById,
  mapDbUser,
  upsertFirebaseUser,
} from '../db/repository.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import type { PortalUser, UserRole } from '../types/portal.ts';

export interface AuthedRequest extends Request {
  authUser?: PortalUser;
  authToken?: string;
}

export async function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice('Bearer '.length).trim()
        : null;
    const cookieToken = parseCookieValue(req.headers.cookie, SESSION_COOKIE_NAME);
    const token = bearerToken || cookieToken;

    if (!token) {
      res.status(401).json({ error: '로그인이 필요합니다.' });
      return;
    }

    const settings = await ensureSchoolSettings();

    // 1. Primary path: HiCampus signed session token (5-digit student ID & teacher ID login)
    const sessionPayload = verifySessionToken(token, settings.sessionSecret);
    if (sessionPayload) {
      const userRow = await findActiveUserById(sessionPayload.userId);
      if (!userRow) {
        res.status(401).json({ error: '계정 정보를 찾을 수 없습니다.' });
        return;
      }
      req.authUser = mapDbUser(userRow);
      req.authToken = token;
      next();
      return;
    }

    // 2. Firebase ID token verification (Google Auth via firebase-admin)
    if (bearerToken) {
      try {
        const decoded = await adminAuth.verifyIdToken(bearerToken);
        const synced = await upsertFirebaseUser(
          decoded.uid,
          decoded.email ?? `${decoded.uid}@firebase.local`,
          decoded.name
        );
        req.authUser = mapDbUser(synced);
        req.authToken = bearerToken;
        next();
        return;
      } catch {
        // Fall through to 401
      }
    }

    res.status(401).json({ error: '세션이 만료되었습니다. 다시 로그인해 주세요.' });
  } catch (error) {
    console.error('Auth middleware error:', error);
    res.status(500).json({ error: '인증 확인 중 오류가 발생했습니다.' });
  }
}

export function requireRoles(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser || !roles.includes(req.authUser.role)) {
      res.status(403).json({ error: '접근 권한이 없습니다.' });
      return;
    }
    next();
  };
}

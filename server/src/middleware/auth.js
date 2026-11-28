import { verifyAuthToken } from '../utils/jwt.js';
import { AppError } from '../utils/errors.js';

export function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies?.sm_token) {
    return req.cookies.sm_token;
  }
  return null;
}

export function requireAuth(req, _res, next) {
  const token = extractToken(req);
  if (!token) {
    return next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
  }

  try {
    const payload = verifyAuthToken(token);
    req.user = {
      id: payload.sub,
      email: payload.email,
    };
    return next();
  } catch {
    return next(new AppError('Invalid or expired session token.', 401, 'INVALID_TOKEN'));
  }
}

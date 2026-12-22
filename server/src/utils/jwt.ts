import jwt from 'jsonwebtoken';

const ACCESS_SECRET = process.env.JWT_SECRET ?? 'hospital-hms-access-secret';
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET ?? 'hospital-hms-refresh-secret';

export interface TokenPayload {
  userId: string;
  email: string;
  roles: string[];
}

export const signAccessToken = (payload: TokenPayload) =>
  jwt.sign(payload, ACCESS_SECRET, { expiresIn: '24h' });

export const signRefreshToken = (payload: TokenPayload) =>
  jwt.sign(payload, REFRESH_SECRET, { expiresIn: '7d' });

export const verifyAccessToken = (token: string): TokenPayload =>
  jwt.verify(token, ACCESS_SECRET) as TokenPayload;

export const verifyRefreshToken = (token: string): TokenPayload =>
  jwt.verify(token, REFRESH_SECRET) as TokenPayload;

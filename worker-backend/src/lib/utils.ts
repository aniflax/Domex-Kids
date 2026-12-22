import * as jose from 'jose';

export function generateDocumentId(): string {
  return crypto.randomUUID().replace(/-/g, '');
}

export function generateCode(): string {
  return String(Math.floor(Math.random() * 10000)).padStart(4, '0');
}

export function generateToken(): string {
  return crypto.randomUUID().replace(/-/g, '');
}

export async function createJWT(payload: Record<string, any>, secret: string): Promise<string> {
  const secretKey = new TextEncoder().encode(secret);
  return await new jose.SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('30d')
    .sign(secretKey);
}

export async function verifyJWT(token: string, secret: string): Promise<Record<string, any> | null> {
  try {
    const secretKey = new TextEncoder().encode(secret);
    const { payload } = await jose.jwtVerify(token, secretKey);
    return payload as Record<string, any>;
  } catch {
    return null;
  }
}

export async function verifyGoogleIdToken(idToken: string, clientId: string): Promise<any> {
  const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${idToken}`);
  if (!response.ok) throw new Error('Invalid Google token');
  const payload = await response.json();
  if (payload.aud !== clientId) throw new Error('Token audience mismatch');
  if (!payload.email_verified) throw new Error('Email not verified');
  return payload;
}

export const RESERVATION_MINUTES = 45;
export const MASTER_PASS_HOURS = 2;

export function formatPrice(price: number | null): string {
  if (price === null || price === undefined) return '';
  return `₹${Number(price).toLocaleString('en-IN')}`;
}

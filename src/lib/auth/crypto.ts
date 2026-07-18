import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
const DEFAULT_COST = 16_384;
const DEFAULT_BLOCK_SIZE = 8;
const DEFAULT_PARALLELIZATION = 1;
const KEY_LENGTH = 32;

function deriveKey(
  pin: string,
  salt: Buffer,
  length: number,
  options: { N: number; r: number; p: number; maxmem: number }
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(pin, salt, length, options, (error, derived) => {
      if (error) reject(error);
      else resolve(derived);
    });
  });
}

function equalBuffers(left: Buffer, right: Buffer): boolean {
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function hashOrganizerPin(pin: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await deriveKey(pin, salt, KEY_LENGTH, {
    N: DEFAULT_COST,
    r: DEFAULT_BLOCK_SIZE,
    p: DEFAULT_PARALLELIZATION,
    maxmem: 64 * 1024 * 1024,
  });
  return [
    "scrypt",
    DEFAULT_COST,
    DEFAULT_BLOCK_SIZE,
    DEFAULT_PARALLELIZATION,
    salt.toString("base64url"),
    derived.toString("base64url"),
  ].join("$");
}

export async function verifyOrganizerPin(pin: string, encoded: string): Promise<boolean> {
  const [algorithm, costText, blockText, parallelText, saltText, hashText] = encoded.split("$");
  if (algorithm !== "scrypt" || !saltText || !hashText) return false;

  const cost = Number(costText);
  const blockSize = Number(blockText);
  const parallelization = Number(parallelText);
  if (![cost, blockSize, parallelization].every(Number.isInteger)) return false;
  if (cost < 2 || cost > 262_144 || blockSize < 1 || blockSize > 32 || parallelization < 1 || parallelization > 16) {
    return false;
  }

  try {
    const expected = Buffer.from(hashText, "base64url");
    const derived = await deriveKey(pin, Buffer.from(saltText, "base64url"), expected.length, {
      N: cost,
      r: blockSize,
      p: parallelization,
      maxmem: 128 * 1024 * 1024,
    });
    return equalBuffers(derived, expected);
  } catch {
    return false;
  }
}

export interface OrganizerSessionPayload {
  version: 1;
  issuedAt: number;
  expiresAt: number;
  nonce: string;
}

export interface TournamentOrganizerSessionPayload {
  version: 2;
  tournamentId: string;
  issuedAt: number;
  expiresAt: number;
  nonce: string;
}

export function createOrganizerSessionToken(secret: string, nowSeconds: number, durationSeconds: number): string {
  const payload: OrganizerSessionPayload = {
    version: 1,
    issuedAt: nowSeconds,
    expiresAt: nowSeconds + durationSeconds,
    nonce: randomBytes(12).toString("base64url"),
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${signature}`;
}

export function verifyOrganizerSessionToken(
  token: string | undefined,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): OrganizerSessionPayload | null {
  if (!token || secret.length < 32) return null;
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra) return null;
  const expected = createHmac("sha256", secret).update(body).digest();
  const received = Buffer.from(signature, "base64url");
  if (!equalBuffers(expected, received)) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as OrganizerSessionPayload;
    if (payload.version !== 1 || !Number.isInteger(payload.issuedAt) || !Number.isInteger(payload.expiresAt)) {
      return null;
    }
    if (payload.issuedAt > nowSeconds + 60 || payload.expiresAt <= nowSeconds) return null;
    return payload;
  } catch {
    return null;
  }
}

export function createTournamentOrganizerSessionToken(
  secret: string,
  tournamentId: string,
  nowSeconds: number,
  durationSeconds: number
): string {
  const payload: TournamentOrganizerSessionPayload = {
    version: 2,
    tournamentId,
    issuedAt: nowSeconds,
    expiresAt: nowSeconds + durationSeconds,
    nonce: randomBytes(12).toString("base64url"),
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${signature}`;
}

export function verifyTournamentOrganizerSessionToken(
  token: string | undefined,
  secret: string,
  tournamentId: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): TournamentOrganizerSessionPayload | null {
  if (!token || secret.length < 32) return null;
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra) return null;
  const expected = createHmac("sha256", secret).update(body).digest();
  const received = Buffer.from(signature, "base64url");
  if (!equalBuffers(expected, received)) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as TournamentOrganizerSessionPayload;
    if (
      payload.version !== 2 ||
      payload.tournamentId !== tournamentId ||
      !Number.isInteger(payload.issuedAt) ||
      !Number.isInteger(payload.expiresAt)
    ) return null;
    if (payload.issuedAt > nowSeconds + 60 || payload.expiresAt <= nowSeconds) return null;
    return payload;
  } catch {
    return null;
  }
}

export function organizerFingerprint(value: string, secret: string): string {
  return createHmac("sha256", secret).update(value || "desconhecido").digest("hex");
}

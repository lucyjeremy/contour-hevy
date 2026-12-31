import "server-only";
import { getIronSession } from "iron-session";
import { cookies } from "next/headers";
import { credentials, HEVY_WEB } from "./config";

export type Session = {
  state: string;
  access: string;
  refresh: string;
  expiresAt: number;
  userId: string;
  username: string;
};

export class Revoked extends Error {}

/** Tokens live only in this encrypted, http-only cookie. There is no database. */
export async function readSession() {
  const c = credentials();
  if (!c) return null;
  return getIronSession<Session>(await cookies(), {
    password: c.sessionSecret,
    cookieName: "contour",
    ttl: 60 * 60 * 24 * 60,
    cookieOptions: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" },
  });
}

type TokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user_id?: string;
  username?: string;
};

export async function requestToken(params: Record<string, string>): Promise<TokenResponse> {
  const c = credentials();
  if (!c) throw new Error("Hevy credentials are not set");
  const res = await fetch(`${HEVY_WEB}/api/token`, {
    method: "POST",
    body: new URLSearchParams({ ...params, client_id: c.id, client_secret: c.secret }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status === 400 || res.status === 401) throw new Revoked("Hevy refused the token");
  if (!res.ok) throw new Error(`Hevy token endpoint answered ${res.status}`);
  return res.json();
}

/**
 * Returns an access token with at least ten minutes left. Each Hevy refresh token works once,
 * so the new pair is saved before it is used, and the browser takes a lock so two tabs never
 * refresh together.
 */
export async function freshAccessToken(session: NonNullable<Awaited<ReturnType<typeof readSession>>>) {
  if (!session.refresh || !session.access) throw new Revoked("Not connected");
  if ((session.expiresAt ?? 0) - Date.now() > 10 * 60_000) return session.access;
  const token = await requestToken({ grant_type: "refresh_token", refresh_token: session.refresh });
  session.access = token.access_token;
  session.refresh = token.refresh_token;
  session.expiresAt = Date.now() + token.expires_in * 1000;
  await session.save();
  return session.access;
}

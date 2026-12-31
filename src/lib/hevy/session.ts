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

/** The lifter ended access, so nothing of theirs may be kept. */
export class Revoked extends Error {}

/** Tokens live in this encrypted, http-only cookie. There is no database. */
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
  if (res.status === 400 || res.status === 401) {
    const body = await res.json().catch(() => null);
    // Our own bad client secret must not look like the lifter ending access.
    if (body?.error === "invalid_client") throw new Error("Hevy refused the client ID or secret");
    throw new Revoked("Hevy refused the token");
  }
  if (!res.ok) throw new Error(`Hevy token endpoint answered ${res.status}`);
  return res.json();
}

/**
 * A refresh token works once. If the page is reloaded while a refresh is under way, the browser
 * never receives the new cookie and asks again with the used token, so the answer is held in
 * memory for a few minutes. This helps only when the same server instance gets both requests.
 */
const renewals = new Map<string, Promise<TokenResponse>>();
const HOLD_MS = 5 * 60_000;

function renew(refresh: string): Promise<TokenResponse> {
  const running = renewals.get(refresh);
  if (running) return running;
  const pending = requestToken({ grant_type: "refresh_token", refresh_token: refresh });
  renewals.set(refresh, pending);
  pending.then(
    () => setTimeout(() => renewals.delete(refresh), HOLD_MS).unref(),
    () => renewals.delete(refresh),
  );
  return pending;
}

/** Returns an access token with at least ten minutes left, saving the new pair before it is used. */
export async function freshAccessToken(session: NonNullable<Awaited<ReturnType<typeof readSession>>>) {
  if (!session.refresh || !session.access) throw new Revoked("Not connected");
  if ((session.expiresAt ?? 0) - Date.now() > 10 * 60_000) return session.access;
  const token = await renew(session.refresh);
  session.access = token.access_token;
  session.refresh = token.refresh_token;
  session.expiresAt = Date.now() + token.expires_in * 1000;
  await session.save();
  return session.access;
}

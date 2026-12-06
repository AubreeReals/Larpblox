import { GetCurrentAuthUserResponse } from "@workspace/api-zod";
import { db, usersTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { Router, type IRouter, type Request, type Response } from "express";
import * as oidc from "openid-client";
import { logger } from "../lib/logger";
import {
  clearSession,
  createSession,
  getOidcConfig,
  getSessionId,
  OIDC_CLIENT_ID,
  SESSION_COOKIE,
  SESSION_TTL,
  type SessionData,
} from "../lib/auth";

const LOGIN_COOKIE_TTL = 10 * 60 * 1000;
const router: IRouter = Router();

function firstForwardedValue(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.split(",")[0]?.trim() || undefined;
}

/**
 * Hosts sit behind reverse proxies. Forwarded headers may contain multiple
 * comma-separated values; using the entire header can build an invalid OIDC
 * redirect_uri and make login loop back to /api/login.
 */
function getOrigin(req: Request): string {
  const forwardedProto = firstForwardedValue(req.headers["x-forwarded-proto"]);
  const forwardedHost = firstForwardedValue(req.headers["x-forwarded-host"]);
  const host = forwardedHost ?? firstForwardedValue(req.headers.host) ?? "localhost";
  const hostImpliesHttps = /(^|\.)replit\.(dev|app)$/i.test(host);
  const protoCandidate = (forwardedProto ?? (req.secure || hostImpliesHttps ? "https" : req.protocol ?? "http"))
    .toLowerCase();
  const proto = protoCandidate === "https" ? "https" : "http";
  return `${proto}://${host}`;
}

function usesSecureCookies(req: Request): boolean {
  return new URL(getOrigin(req)).protocol === "https:";
}

function setSessionCookie(req: Request, res: Response, sid: string): void {
  res.cookie(SESSION_COOKIE, sid, {
    httpOnly: true,
    secure: usesSecureCookies(req),
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL,
  });
}

function setLoginCookie(req: Request, res: Response, name: string, value: string): void {
  res.cookie(name, value, {
    httpOnly: true,
    secure: usesSecureCookies(req),
    sameSite: "lax",
    path: "/",
    maxAge: LOGIN_COOKIE_TTL,
  });
}

function clearLoginCookies(res: Response): void {
  for (const name of ["code_verifier", "nonce", "state", "return_to"]) {
    res.clearCookie(name, { path: "/", sameSite: "lax" });
  }
}

function showLoginError(res: Response, message: string, status = 400): void {
  res.status(status).type("html").send(
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign-in problem</title></head><body style="font:16px system-ui;max-width:620px;margin:48px auto;padding:0 20px;line-height:1.5;color:#222"><h1>Couldn't sign you in</h1><p>${message}</p><p><a href="/api/login">Try signing in again</a> · <a href="/">Return to Crossroads</a></p></body></html>`,
  );
}

function safeReturnPath(value: unknown): string {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//")
    ? value
    : "/";
}

function claimString(
  claims: Record<string, unknown>,
  ...names: string[]
): string | null {
  for (const name of names) {
    if (typeof claims[name] === "string" && claims[name].trim()) {
      return (claims[name] as string).trim();
    }
  }
  return null;
}

async function upsertUser(claims: Record<string, unknown>) {
  const id = claimString(claims, "sub");
  if (!id) throw new Error("The identity provider returned no subject.");
  const userData = {
    id,
    email: claimString(claims, "email"),
    username: claimString(claims, "preferred_username", "username"),
    firstName: claimString(claims, "first_name", "given_name"),
    lastName: claimString(claims, "last_name", "family_name"),
    profileImageUrl: claimString(claims, "profile_image_url", "picture"),
  };
  const [user] = await db
    .insert(usersTable)
    .values(userData)
    .onConflictDoUpdate({
      target: usersTable.id,
      set: { ...userData, updatedAt: new Date() },
    })
    .returning();
  return user;
}

router.get("/auth/user", (req: Request, res: Response): void => {
  res.json(
    GetCurrentAuthUserResponse.parse({
      user: req.isAuthenticated() ? req.user : null,
    }),
  );
});

router.get("/login", async (req: Request, res: Response): Promise<void> => {
  let config: oidc.Configuration;
  try {
    config = await getOidcConfig();
  } catch (error) {
    logger.error({ err: error }, "Could not initialize sign-in provider");
    showLoginError(res, "The sign-in provider is not configured correctly. Please try again later.", 500);
    return;
  }
  const callbackUrl = new URL("/api/callback", getOrigin(req)).href;
  const state = oidc.randomState();
  const nonce = oidc.randomNonce();
  const codeVerifier = oidc.randomPKCECodeVerifier();
  const codeChallenge = await oidc.calculatePKCECodeChallenge(codeVerifier);
  const redirectTo = oidc.buildAuthorizationUrl(config, {
    redirect_uri: callbackUrl,
    scope: process.env.OIDC_SCOPE ?? "openid email profile offline_access",
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    state,
    nonce,
  });
  if (process.env.OIDC_ACCESS_TYPE) {
    redirectTo.searchParams.set("access_type", process.env.OIDC_ACCESS_TYPE);
  }
  if (process.env.OIDC_PROMPT) {
    redirectTo.searchParams.set("prompt", process.env.OIDC_PROMPT);
  }
  setLoginCookie(req, res, "code_verifier", codeVerifier);
  setLoginCookie(req, res, "nonce", nonce);
  setLoginCookie(req, res, "state", state);
  setLoginCookie(req, res, "return_to", safeReturnPath(req.query.returnTo));
  res.redirect(redirectTo.href);
});

router.get("/callback", async (req: Request, res: Response): Promise<void> => {
  let config: oidc.Configuration;
  try {
    config = await getOidcConfig();
  } catch (error) {
    logger.error({ err: error }, "Could not initialize sign-in callback");
    showLoginError(res, "The sign-in provider is not configured correctly. Please try again later.", 500);
    return;
  }

  const codeVerifier = req.cookies?.code_verifier;
  const nonce = req.cookies?.nonce;
  const expectedState = req.cookies?.state;
  if (!codeVerifier || !nonce || !expectedState) {
    logger.warn({ hasVerifier: Boolean(codeVerifier), hasNonce: Boolean(nonce), hasState: Boolean(expectedState) }, "Sign-in callback is missing temporary cookies");
    clearLoginCookies(res);
    showLoginError(res, "Your sign-in session expired or the browser did not return its sign-in cookies. Please retry, and make sure cookies are enabled.");
    return;
  }

  // req.originalUrl retains the /api prefix when this router is mounted under /api.
  // Construct the exact URL received by the callback; OIDC validates its query against the login request.
  const currentUrl = new URL(req.originalUrl || req.url, getOrigin(req));
  let tokens: oidc.TokenEndpointResponse & oidc.TokenEndpointResponseHelpers;
  try {
    tokens = await oidc.authorizationCodeGrant(config, currentUrl, {
      pkceCodeVerifier: codeVerifier,
      expectedNonce: nonce,
      expectedState,
      idTokenExpected: true,
    });
  } catch (error) {
    logger.warn({ err: error }, "Sign-in callback validation failed");
    clearLoginCookies(res);
    showLoginError(res, "The sign-in response could not be verified. This can happen if the login page was open too long or the site address changed. Please retry.");
    return;
  }

  const returnTo = safeReturnPath(req.cookies?.return_to);
  clearLoginCookies(res);
  const claims = tokens.claims();
  if (!claims) {
    logger.warn("Sign-in provider returned no ID-token claims");
    showLoginError(res, "The sign-in provider did not return account information. Please retry.");
    return;
  }

  try {
    const user = await upsertUser(claims as unknown as Record<string, unknown>);
    const now = Math.floor(Date.now() / 1000);
    const sessionData: SessionData = {
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        firstName: user.firstName,
        lastName: user.lastName,
        profileImageUrl: user.profileImageUrl,
      },
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_at: tokens.expiresIn() ? now + tokens.expiresIn()! : claims.exp,
    };
    setSessionCookie(req, res, await createSession(sessionData));
    res.redirect(returnTo);
  } catch (error) {
    logger.error({ err: error }, "Sign-in succeeded but account session could not be saved");
    showLoginError(res, "Your identity was verified, but the app could not save the session. Check the server/database logs and retry.", 500);
  }
});

router.get("/logout", async (req: Request, res: Response): Promise<void> => {
  let config: oidc.Configuration;
  try {
    config = await getOidcConfig();
  } catch (error) {
    logger.error({ err: error }, "Could not initialize logout provider");
    clearSession(res, getSessionId(req)).catch(() => undefined);
    res.redirect("/");
    return;
  }
  const origin = getOrigin(req);
  const returnTo = safeReturnPath(req.query.returnTo);
  await clearSession(res, getSessionId(req));
  if (!config.serverMetadata().end_session_endpoint) {
    res.redirect(returnTo);
    return;
  }
  const endSessionUrl = oidc.buildEndSessionUrl(config, {
    client_id: OIDC_CLIENT_ID,
    post_logout_redirect_uri: new URL(returnTo, `${origin}/`).href,
  });
  res.redirect(endSessionUrl.href);
});

export default router;

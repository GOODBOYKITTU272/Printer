export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function getAppUrl(req?: Request): string {
  if (req) {
    const forwardedHost = req.headers.get("x-forwarded-host");
    const host = forwardedHost || req.headers.get("host");
    const proto =
      req.headers.get("x-forwarded-proto") ||
      new URL(req.url).protocol.replace(":", "");
    if (host) {
      return `${proto}://${host}`;
    }
    const url = new URL(req.url);
    return `${url.protocol}//${url.host}`;
  }
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.trim().replace(/\/$/, "");
  }
  return "http://localhost:3000";
}

/**
 * Canonical public URL for email links so webhook requests on *.vercel.app still link to https://snap.applywizz.ai.
 */
export function getPublicPortalUrl(req?: Request): string {
  const runtimeOverride = process.env.APP_PUBLIC_URL?.trim();
  if (runtimeOverride) {
    return runtimeOverride.replace(/\/$/, "");
  }
  const nextPublic = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (
    nextPublic &&
    !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(nextPublic)
  ) {
    return nextPublic.replace(/\/$/, "");
  }
  return getAppUrl(req);
}

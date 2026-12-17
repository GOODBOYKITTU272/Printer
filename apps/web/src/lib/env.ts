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
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  }
  return "http://localhost:3000";
}

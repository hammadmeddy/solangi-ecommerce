/**
 * A short, safe label for an unexpected server error, shown to the user next to
 * a generic message so a failure on the live site can be traced without logs:
 * a Prisma code ("P2003"), a mail/network code ("EAUTH", "ETIMEDOUT"), or the
 * error's class name. Never the message itself, which can contain data.
 */
export function errorRef(err: unknown): string {
  if (err && typeof err === "object") {
    const e = err as { code?: unknown; errorCode?: unknown; name?: unknown };
    if (typeof e.code === "string" && /^[A-Z0-9_]{2,24}$/.test(e.code)) return e.code;
    if (typeof e.errorCode === "string" && /^[A-Z0-9_]{2,24}$/.test(e.errorCode)) return e.errorCode;
    if (typeof e.name === "string" && /^[A-Za-z]{2,40}$/.test(e.name)) return e.name;
  }
  return "unknown";
}

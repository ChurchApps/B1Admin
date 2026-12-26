// Sign-in links carry a session or password-setup token in the address (#jwt=, ?auth=). Error reports and
// session replays must never store one.
const TOKEN_PARAM = /([?#&](?:jwt|auth|mfaToken)=)[^&#\s"'<>]+/gi;

export const scrubTokens = (text: string): string => text.replace(TOKEN_PARAM, "$1[removed]");

export const hasTokenInUrl = (url: string): boolean => /[?#&](?:jwt|auth|mfaToken)=[^&#]/i.test(url);

// Cleans every string of a Sentry event in place. Only plain objects and arrays are walked.
export function scrubEvent<T>(event: T): T {
  const seen = new WeakSet<object>();
  const walk = (value: unknown): unknown => {
    if (typeof value === "string") return scrubTokens(value);
    if (!value || typeof value !== "object" || seen.has(value)) return value;
    const proto = Object.getPrototypeOf(value);
    if (!Array.isArray(value) && proto !== Object.prototype && proto !== null) return value;
    seen.add(value);
    const target = value as Record<string, unknown>;
    for (const key of Object.keys(target)) {
      if (key === "sdkProcessingMetadata") continue;
      const cleaned = walk(target[key]);
      if (cleaned !== target[key]) target[key] = cleaned;
    }
    return value;
  };
  return walk(event) as T;
}

// Links and frames that hand the session to another app hold the token in their address.
export const REPLAY_BLOCK = ["a[href*=\"jwt=\"]", "iframe[src*=\"jwt=\"]"];

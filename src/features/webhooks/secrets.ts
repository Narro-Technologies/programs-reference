// Webhook signing secrets: SERVER ONLY. Import this from route handlers and server actions, never from a client component.
// Narro returns a secret (whsec_...) once, when an endpoint is created. This demo keeps it in server memory so its receiver can verify
// that endpoint's deliveries, and it never puts it in an answer, a page or a log. A real receiver keeps it in a secret store and
// reads it from the environment (NARRO_WEBHOOK_SECRET). The memory is lost when the server restarts: register the endpoint again, or set NARRO_WEBHOOK_SECRET.

const state = globalThis as unknown as { __v2WebhookSecrets?: Map<string, string> };
const secrets = (state.__v2WebhookSecrets ??= new Map<string, string>());

export function rememberSecret(endpointId: string, secret: string): void {
  if (endpointId && secret) secrets.set(endpointId, secret);
}

export function forgetSecret(endpointId: string): void {
  secrets.delete(endpointId);
}

/** Every secret the receiver may verify against: the one in the environment, then each endpoint registered through this app. */
export function signingSecrets(): string[] {
  const out = new Set<string>(secrets.values());
  if (process.env.NARRO_WEBHOOK_SECRET) out.add(process.env.NARRO_WEBHOOK_SECRET);
  return [...out];
}

/** An endpoint as the browser may see it: the secret is removed, whatever the API sent. */
export function withoutSecret<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withoutSecret) as unknown as T;
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (key === "secret" || key === "signing_secret") continue;
    out[key] = withoutSecret(item);
  }
  return out as T;
}

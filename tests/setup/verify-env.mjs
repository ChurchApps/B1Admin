const DEFAULT_BASE_URL = "http://localhost:3101";
const API_BASE = process.env.API_BASE || "http://localhost:8084";
// Tests work against either ENVIRONMENT=demo (stage demo deployments) or
// ENVIRONMENT=dev pointed at localhost — same set reset-demo accepts.
const ALLOWED_ENVIRONMENTS = ["demo", "dev"];
const REQUIRED_MODULES = ["membership", "attendance", "content", "giving", "messaging", "doing"];

class VerifyEnvError extends Error {
  constructor(message) {
    super(message);
    this.name = "VerifyEnvError";
  }
}

function refuse(lines) {
  const body = Array.isArray(lines) ? lines.join("\n  ") : lines;
  throw new VerifyEnvError(
    [
      "",
      "========================================",
      "B1Admin tests refused to run.",
      `  ${body}`,
      "========================================",
      "",
    ].join("\n")
  );
}

function checkBaseUrl() {
  const raw = process.env.BASE_URL || DEFAULT_BASE_URL;
  let url;
  try {
    url = new URL(raw);
  } catch {
    refuse(`BASE_URL "${raw}" is not a valid URL.`);
  }
  if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    refuse([
      `BASE_URL "${raw}" is not local.`,
      "Tests only run against a localhost BASE_URL (default http://localhost:3101).",
    ]);
  }
}

async function checkApiHealth() {
  let health;
  try {
    const res = await fetch(`${API_BASE}/health`);
    if (!res.ok) refuse(`GET ${API_BASE}/health returned HTTP ${res.status}.`);
    health = await res.json();
  } catch (err) {
    if (err instanceof VerifyEnvError) throw err;
    refuse([
      `Could not reach Api at ${API_BASE}/health.`,
      `Error: ${err instanceof Error ? err.message : String(err)}`,
      "The Api dev server should already be running (Playwright webServer starts it).",
    ]);
  }
  // Only the loopback, temporary SQLite fixture opts in. Real self-hosted installations remain excluded.
  if (health.environment === "selfhost" && health.disposableSQLite === true && /^http:\/\/(127\.0\.0\.1|localhost):[0-9]+$/.test(API_BASE)) return;
  if (!ALLOWED_ENVIRONMENTS.includes(health.environment)) {
    refuse([
      `Api reports environment="${health.environment}" but must be one of: ${ALLOWED_ENVIRONMENTS.join(", ")}.`,
      "Set ENVIRONMENT=demo or ENVIRONMENT=dev (against localhost) in Api/.env and restart the Api.",
    ]);
  }
}

async function checkDbConnections() {
  let body;
  try {
    const res = await fetch(`${API_BASE}/health/database-connections`);
    body = await res.json();
    if (!res.ok && res.status !== 503) {
      refuse(`GET ${API_BASE}/health/database-connections returned HTTP ${res.status}.`);
    }
  } catch (err) {
    if (err instanceof VerifyEnvError) throw err;
    refuse(`Could not reach ${API_BASE}/health/database-connections: ${err instanceof Error ? err.message : String(err)}`);
  }
  const loaded = body?.modules?.loaded ?? [];
  const missing = REQUIRED_MODULES.filter((m) => !loaded.includes(m));
  if (missing.length > 0) {
    refuse([
      `Api is missing database connections for: ${missing.join(", ")}.`,
      "Start Api with yarn dev and check that its local SQLite directory is writable.",
    ]);
  }
}

export async function verifyEnv({ fullCheck } = {}) {
  checkBaseUrl();
  if (fullCheck) {
    await checkApiHealth();
    await checkDbConnections();
  }
}

export { VerifyEnvError };

// Build the three source images first. This test only touches its own random project.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const images = process.argv[2] || "b1church";
assert.match(images, /^[a-z0-9][a-z0-9_-]*$/);
const socket = createServer().listen(0, "127.0.0.1");
await once(socket, "listening");
const port = socket.address().port;
socket.close();
const origin = "http://127.0.0.1:" + port;
const project = "b1test" + randomBytes(8).toString("hex");
const cwd = mkdtempSync(join(tmpdir(), "b1-smoke-"));
const env = { PATH: process.env.PATH, HOME: process.env.HOME, DOCKER_HOST: process.env.DOCKER_HOST, COMPOSE_PROJECT_NAME: project };
const run = (cmd, ...args) => execFileSync(cmd, args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
const compose = (...args) => run("docker", "compose", "-p", project, ...args);
const manage = (...args) => run("./deploy/b1", ...args);
const down = () => compose("down", "--volumes");
const post = async (url, body, jwt) => {
  const response = await fetch(origin + "/api" + url, {
    method: "POST", headers: { "Content-Type": "application/json", ...(jwt && { Authorization: "Bearer " + jwt }) },
    body: JSON.stringify(body)
  });
  assert.equal(response.status, 200, url);
  return response.json();
};
const waitApi = async () => {
  for (let i = 0; i < 60; i++) {
    if ((await fetch(origin + "/api/health").catch(() => null))?.ok) return;
    await sleep(500);
  }
  assert.fail("Caddy could not reach the API");
};
mkdirSync(join(cwd, "deploy"));
for (const file of ["deploy/b1", "deploy/Caddyfile", "docker-compose.yml"]) {
  copyFileSync(new URL("../" + file, import.meta.url), join(cwd, file));
}
writeFileSync(join(cwd, ".env"), [
  "COMPOSE_PROJECT_NAME=" + project, "COMPOSE_FILE=docker-compose.yml:test.yml", "B1_VERSION=stable", "SITE_ADDRESS=http://127.0.0.1", "PUBLIC_URL=" + origin, ""
].join("\n"));
writeFileSync(join(cwd, "test.yml"), `services:
  caddy:
    ports: !override ["127.0.0.1:${port}:80"]
` + ["api", "b1admin", "b1app"].map(service =>
  "  " + service + ":\n    image: " + images + "-" + service + ":source\n    pull_policy: never\n"
).join(""));

try {
  const config = JSON.parse(compose("config", "--format", "json"));
  assert.equal(config.name, project);
  assert.deepEqual(Object.keys(config.services).sort(), ["api", "b1admin", "b1app", "caddy"]);
  assert(!Object.keys(config.services.api.environment).some(k => k.endsWith("CONNECTION_STRING") || k === "API_BIBLE_KEY"));
  compose("up", "-d", "--wait", "--wait-timeout", "180");
  await waitApi();
  assert.equal((await fetch(origin + "/admin/")).status, 200);
  compose("exec", "-T", "b1app", "test", "!", "-e", "/app/public/votd");
  assert.equal((await fetch(origin + "/api/content/bibles/stats")).status, 404);
  // A portal request before signup must not cache an unknown church for later visitors.
  await fetch(origin + "/", { redirect: "manual" });
  const email = "sqlite@example.org";
  const password = randomBytes(20).toString("hex");
  const user = await post("/membership/users/register", { email, firstName: "École", lastName: "こんにちは", appName: "B1" });
  assert((await post("/membership/users/setPasswordGuid", { authGuid: user.authGuid, newPassword: password })).success);
  const login = () => post("/membership/users/login", { email, password, appName: "B1" });
  const initial = await login();
  const church = await post("/membership/churches/add", {
    name: "Church", address1: "1 Main St", city: "Town", state: "MO", zip: "12345", country: "US"
  }, initial.user.jwt);
  const select = token => post("/membership/churches/select", { churchId: church.id }, token);
  const selection = await select(initial.user.jwt);
  assert(selection.person.id);
  assert.equal(church.subDomain, "church");
  for (const path of ["/", "/locales/en.json", "/apphelper/locales/en.json"]) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path);
    assert.equal(new URL(response.url).origin, origin);
    if (path.endsWith(".json")) assert(Object.keys(await response.json()).length > 0);
  }
  const [file] = await post("/content/files", [{
    contentType: "website", contentId: "test", fileName: "sample.txt",
    fileType: "text/plain", fileContents: "data:text/plain;base64,dGVzdA=="
  }], selection.jwt);
  assert(file.contentPath.startsWith(origin + "/api/content/"));
  compose("exec", "-T", "api", "node", "tools/selfhost/grant-admin.mjs", user.id, email);
  manage("backup");
  await waitApi();
  const dir = "backups/" + readdirSync(join(cwd, "backups"))[0];
  down();
  manage("restore", dir);
  await waitApi();
  assert.equal(await (await fetch(file.contentPath)).text(), "test");
  assert.equal((await select(initial.user.jwt)).person.id, selection.person.id);
  const again = await login();
  assert(again.userChurches[0].apis.some(api => api.permissions.some(p => p.contentType === "Server" && p.action === "Admin")));
  compose("exec", "-T", "api", "touch", "/app/content/extra");
  manage("rollback");
  await waitApi();
  compose("exec", "-T", "api", "test", "!", "-e", "/app/content/extra");
  appendFileSync(join(cwd, dir, "state.tgz"), "invalid");
  assert.throws(() => manage("restore", dir));
  await waitApi();
  assert.equal((await select(initial.user.jwt)).person.id, selection.person.id);
  console.log("SQLite signup, church, admin, persistent credentials, content, restore, rollback and checksum validation passed.");
} finally {
  down();
  rmSync(cwd, { recursive: true, force: true });
}

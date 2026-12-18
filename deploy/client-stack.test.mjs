// Run installer logic against a Docker stub, then resolve the generated files with real Compose.
// No daemon, network, volumes or existing .env are used.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "b1-client-stack-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { PATH: process.env.PATH, HOME: process.env.HOME };
  mkdirSync(join(cwd, "deploy"));
  for (const item of ["deploy/b1", "deploy/Caddyfile", "docker-compose.yml", "docker-compose.build.yml", "docker-compose.checkin.yml", "docker-compose.transfer.yml"]) {
    copyFileSync(new URL("../" + item, import.meta.url), join(cwd, item));
  }
  writeFileSync(join(cwd, "docker"), `#!/bin/sh
case "$1 $2" in
  "volume inspect") exit 1 ;;
  "volume ls"|"compose version"|"compose build"|"compose pull"|"compose up") exit 0 ;;
  *) echo "Unexpected operation" >&2; exit 2 ;;
esac
`, { mode: 0o700 });
  const install = (...args) => execFileSync("bash", ["deploy/b1", "install", ...args], {
    cwd, env: { ...env, PATH: cwd + ":" + env.PATH }, stdio: "pipe"
  });
  const config = () => JSON.parse(execFileSync("docker", ["compose", "config", "--format", "json"], { cwd, env }));
  return { cwd, install, config };
}

for (const clients of [[], ["transfer"], ["checkin"], ["transfer", "checkin"]]) {
  test("Install " + (clients.join(" + ") || "without clients"), t => {
    const { cwd, install, config } = fixture(t);
    const domain = clients.length === 2 ? "church.example.org" : "localhost";
    const origin = domain === "localhost" ? "http://localhost" : "https://" + domain;
    install("--domain", domain, ...clients.map(name => "--" + name));
    const stack = config();
    const { caddy, api, b1checkin, b1transfer } = stack.services;
    assert.equal(caddy.ports.length, 3);
    assert.equal(api.environment.B1APP_ROOT, origin);
    assert.deepEqual(Object.keys(caddy.depends_on).sort(), ["api", "b1admin", "b1app", ...clients.map(name => "b1" + name)].sort());
    assert.equal((caddy.configs || []).length, clients.length);
    assert.match(readFileSync(join(cwd, "deploy/Caddyfile"), "utf8"), /import \/etc\/caddy\/clients\/\*\.caddy/);
    for (const name of clients) {
      const service = stack.services["b1" + name];
      assert.equal(service.ports, undefined);
      assert.equal(service.volumes, undefined);
      assert.equal(service.healthcheck.test[0], "CMD");
      assert.equal(service.pull_policy, "never");
      const site = stack.configs[name + "-site"].content;
      const url = (domain === "localhost" ? "http://" : "") + name + "." + domain;
      assert.ok(site.startsWith(url + " {"));
      assert.equal(stack.services.b1admin.build.args["VITE_SELFHOST_" + name.toUpperCase()], url);
      assert.ok(site.includes("reverse_proxy b1" + name + ":8080"));
    }
    if (b1checkin) assert.ok(stack.configs["checkin-site"].content.includes("not path / /_expo/* /assets/*"));
    if (b1checkin) assert.deepEqual(b1checkin.build.args, {
      EXPO_PUBLIC_API_ROOT: origin + "/api", EXPO_PUBLIC_APP_ROOT: origin, EXPO_PUBLIC_CONTENT_ROOT: origin + "/api/content"
    });
    if (b1transfer) {
      assert.equal(b1transfer.build.args.VITE_B1_ROOT, origin);
      assert.match(b1transfer.build.dockerfile_inline, /VITE_API_BASE_URL="\/api"/);
      assert.match(stack.configs["transfer-site"].content, /reverse_proxy api:8084/);
    }
  });
}

test("Published bundle requests cannot silently use unversioned client builds", t => {
  const { install, cwd } = fixture(t);
  assert.throws(() => install("--version", "1.2.3", "--transfer"), /Optional clients require a source build/);
  assert.equal(existsSync(join(cwd, ".env")), false);
});

test("Self-hosted settings keep login credentials on the admin origin", async () => {
  const { clientLinks } = await import("../src/settings/clientLinks.ts");
  assert.deepEqual(clientLinks(true, undefined, undefined, "id", "secret"), { transfer: undefined, checkin: undefined });
  assert.deepEqual(clientLinks(true, "transfer.example.org", "http://checkin.localhost", "id", "secret"),
    { transfer: "https://transfer.example.org/login", checkin: "http://checkin.localhost" });
  assert.equal(clientLinks(true, "http://127.0.0.1:13102", undefined, "id", "secret").transfer, "http://127.0.0.1:13102/login");
  assert.equal(clientLinks(true, "http://127.0.0.1:13102@host.invalid", undefined, "id", "secret").transfer, undefined);
  assert.equal(clientLinks(true, "javascript:void(0)", undefined, "id", "secret").transfer, undefined);
  assert.equal(clientLinks(false, undefined, undefined, "abc", "a/b").transfer, "https://transfer.b1.church/login?churchId=abc#jwt=a%2Fb");
});

test("One-line bootstrap downloads just the requested client overlay", t => {
  const { cwd } = fixture(t);
  writeFileSync(join(cwd, "curl"), `#!/bin/sh
set -eu
test "$1" = -fsSL
test "$3" = -o
cp "../$4" "$4"
`, { mode: 0o700 });
  const installer = new URL("./install.sh", import.meta.url);
  const env = { PATH: cwd + ":" + process.env.PATH, HOME: process.env.HOME };
  execFileSync("bash", [installer.pathname, "--checkin"], { cwd, env });
  const stack = join(cwd, "b1church");
  assert.ok(existsSync(join(stack, "docker-compose.checkin.yml")));
  assert.ok(!existsSync(join(stack, "docker-compose.transfer.yml")));
  assert.match(readFileSync(join(stack, ".env"), "utf8"), /COMPOSE_FILE=.*:docker-compose.checkin.yml\n/);
});

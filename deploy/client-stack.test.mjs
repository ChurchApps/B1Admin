// Run installer logic against a Docker stub, then resolve the generated files with real Compose.
// No daemon, network, volumes or existing .env are used.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, statSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "b1-client-stack-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { PATH: process.env.PATH, HOME: process.env.HOME };
  mkdirSync(join(cwd, "deploy"));
  writeFileSync(join(cwd, "ss"), "#!/bin/sh\nexit 0\n", { mode: 0o700 });
  for (const item of ["deploy/b1", "deploy/manager.py", "deploy/Caddyfile", "docker-compose.yml", "docker-compose.build.yml", "docker-compose.checkin.yml", "docker-compose.transfer.yml"]) {
    copyFileSync(new URL("../" + item, import.meta.url), join(cwd, item));
  }
  writeFileSync(join(cwd, "docker"), `#!/bin/sh
case "$1 $2" in
  "info ") exit 0 ;;
  "volume inspect") exit 1 ;;
  "volume ls"|"compose config"|"compose version"|"compose build"|"compose pull"|"compose up") exit 0 ;;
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
    assert.ok(caddy.ports.every(p => p.host_ip === "0.0.0.0"));
    assert.equal(caddy.environment.SITE_ADDRESS, domain === "localhost" ? ":80" : domain);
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
  writeFileSync(join(cwd, "systemctl"), "#!/bin/sh\nexit 1\n", { mode: 0o700 });
  const installer = new URL("./install.sh", import.meta.url);
  const env = { PATH: cwd + ":" + process.env.PATH, HOME: process.env.HOME };
  execFileSync("bash", [installer.pathname, "--checkin"], { cwd, env });
  const stack = join(cwd, "b1church");
  assert.ok(existsSync(join(stack, "docker-compose.checkin.yml")));
  assert.ok(!existsSync(join(stack, "docker-compose.transfer.yml")));
  assert.match(readFileSync(join(stack, ".env"), "utf8"), /COMPOSE_FILE=.*:docker-compose.checkin.yml\n/);
});

test("Nightly timer uses the installation directory and never embeds configuration", { skip: process.getuid() === 0 }, t => {
  const { cwd, install } = fixture(t);
  install();
  writeFileSync(join(cwd, ".env"), "SMTP_PASS=private-value\n", { flag: "a" });
  writeFileSync(join(cwd, "systemctl"), '#!/bin/sh\necho "$@" >> calls\n', { mode: 0o700 });
  const env = { HOME: cwd, PATH: cwd + ":" + process.env.PATH };
  const run = () => execFileSync("bash", ["deploy/b1", "schedule"], { cwd, env, encoding: "utf8" });
  const result = run();
  assert.equal(run(), result);
  const name = result.match(/b1-backup-[a-f0-9]+/)[0];
  const path = join(cwd, ".config/systemd/user", name);
  const service = readFileSync(path + ".service", "utf8");
  assert.ok(service.includes("WorkingDirectory=" + cwd + "\n"));
  assert.ok(service.includes("ExecStart=/bin/bash deploy/b1 nightly"));
  assert.ok(!service.includes("private-value"));
  assert.match(readFileSync(path + ".timer", "utf8"), /03:00:00\nPersistent=true/);
  assert.ok(readFileSync(join(cwd, "calls"), "utf8").includes("--user enable --now " + name + ".timer"));
});

test("Host service runs from the private installation without reading secrets into systemd", { skip: process.getuid() === 0 }, t => {
  const { cwd, install } = fixture(t);
  install();
  writeFileSync(join(cwd, ".env"), "SMTP_PASS=ignored-secret\n", { flag: "a" });
  writeFileSync(join(cwd, "systemctl"), '#!/bin/sh\necho "$@" >> calls\n', { mode: 0o700 });
  const env = { HOME: cwd, PATH: cwd + ":" + process.env.PATH };
  const run = (...args) => execFileSync("bash", ["deploy/b1", ...args], { cwd, env, encoding: "utf8", stdio: "pipe" });
  const name = run("manager").match(/b1-manager-[a-f0-9]+/)[0];
  const service = readFileSync(join(cwd, ".config/systemd/user", name + ".service"), "utf8");
  assert.match(service, /ExecStart=\/usr\/bin\/python3 -I deploy\/manager.py/);
  assert.ok(!service.includes("ignored-secret"));
  assert.match(run("schedule", "01:25"), /01:25/);
  assert.throws(() => run("schedule", "25:65"), /24-hour time/);
});

test("The system manager can schedule backups without HOME", { skip: process.getuid() !== 0 }, t => {
  const { cwd, install } = fixture(t);
  install();
  // Stop before any unit files are written. A root service has no user HOME.
  writeFileSync(join(cwd, "systemctl"), "#!/bin/sh\nexit 0\n", { mode: 0o700 });
  assert.throws(() => execFileSync("bash", ["deploy/b1", "schedule", "invalid"], {
    cwd, env: { PATH: cwd + ":" + process.env.PATH }, stdio: "pipe"
  }), /24-hour time/);
});

test("An inaccessible Docker daemon fails before downloading or creating an install", t => {
  const { cwd } = fixture(t);
  writeFileSync(join(cwd, "docker"), '#!/bin/sh\ntest "$1" = compose\n', { mode: 0o700 });
  const env = { PATH: cwd + ":" + process.env.PATH, HOME: cwd };
  assert.throws(() => execFileSync("bash", [new URL("./install.sh", import.meta.url).pathname], {
    cwd, env, stdio: "pipe"
  }), /Cannot access Docker/);
  assert.equal(existsSync(join(cwd, "b1church")), false);
});

test("preview bootstraps matching Git contexts and prints the private link", t => {
  const { cwd } = fixture(t);
  const key = "a".repeat(64);
  writeFileSync(join(cwd, "curl"), `#!/bin/sh
set -eu
test "$2" = "https://raw.githubusercontent.com/ChurchApps/B1Admin/selfhost/host-management/$4"
cp "../$4" "$4"
`, { mode: 0o700 });
  // Default POSIX ACLs on /opt can take precedence over the shell umask.
  if (existsSync("/usr/bin/setfacl")) execFileSync("setfacl", ["-d", "-m", "g::rwx", cwd]);
  const docker = join(cwd, "docker");
  writeFileSync(docker, readFileSync(docker, "utf8").replace('case "$1 $2" in',
    `case "$1 $2" in
  "compose exec") test "$*" = "compose exec -T api node tools/selfhost/grant-admin.mjs --setup" || exit 2; echo ${key} ;;`));
  writeFileSync(join(cwd, "systemctl"), "#!/bin/sh\nexit 1\n", { mode: 0o700 });
  const env = { PATH: cwd + ":" + process.env.PATH, HOME: cwd };
  const output = execFileSync("bash", [new URL("./install.sh", import.meta.url).pathname, "--preview"], {
    cwd, env, encoding: "utf8", stdio: "pipe"
  });
  assert.ok(output.includes("http://localhost/admin/#setup=" + key));
  const stack = join(cwd, "b1church");
  assert.ok(!readFileSync(join(stack, ".env"), "utf8").includes(key));
  const config = JSON.parse(execFileSync("docker", ["compose", "config", "--format", "json"], { cwd: stack }));
  for (const repo of ["Api", "B1Admin", "B1App"]) {
    assert.equal(config.services[repo.toLowerCase()].build.context, "https://github.com/ChurchApps/" + repo + ".git#selfhost/host-management");
  }
});

test("retry after a failed image build preserves the original config and refuses a completed install", t => {
  const { cwd } = fixture(t);
  // Default POSIX ACLs on /opt can take precedence over the shell umask.
  if (existsSync("/usr/bin/setfacl")) execFileSync("setfacl", ["-d", "-m", "g::rwx", cwd]);
  const docker = join(cwd, "docker");
  const original = readFileSync(docker, "utf8");
  writeFileSync(docker, original.replace('case "$1 $2" in', 'case "$1 $2" in\n  "compose build") exit 17 ;;'));
  writeFileSync(join(cwd, "curl"), '#!/bin/sh\ncp "../$4" "$4"\n', { mode: 0o700 });
  writeFileSync(join(cwd, "ss"), "#!/bin/sh\nexit 0\n", { mode: 0o700 });
  writeFileSync(join(cwd, "systemctl"), "#!/bin/sh\nexit 1\n", { mode: 0o700 });
  const env = { PATH: cwd + ":" + process.env.PATH, HOME: cwd };
  const run = (...args) => execFileSync("bash", [new URL("./install.sh", import.meta.url).pathname, "--preview", ...args], {
    cwd, env, stdio: "pipe", encoding: "utf8"
  });
  assert.throws(() => run(), e => e.status === 17);
  const stack = join(cwd, "b1church");
  assert.equal(statSync(stack).mode & 0o777, 0o700);
  const config = join(stack, ".env");
  writeFileSync(config, "EXISTING_SETTING=keep\n", { flag: "a" });
  assert.throws(() => run("--domain", "different.example.org"), /different options/);
  writeFileSync(docker, original);
  assert.match(run(), /Resuming/);
  assert.match(readFileSync(config, "utf8"), /EXISTING_SETTING=keep/);
  assert.equal(existsSync(join(stack, ".installing")), false);
  assert.throws(() => run(), /Existing installation/);
});

test("occupied web port stops bootstrap before any download", t => {
  const { cwd } = fixture(t);
  writeFileSync(join(cwd, "ss"), "#!/bin/sh\necho LISTEN\n", { mode: 0o700 });
  const env = { PATH: cwd + ":" + process.env.PATH, HOME: cwd };
  assert.throws(() => execFileSync("bash", [new URL("./install.sh", import.meta.url).pathname], { cwd, env, stdio: "pipe" }), /Ports 80 and 443/);
  assert.equal(existsSync(join(cwd, "b1church")), false);
});

test("managed installation requires all three valid image digests before pulling", t => {
  const { cwd } = fixture(t);
  const digest = "sha256:" + "a".repeat(64);
  const sha = "b".repeat(40);
  writeFileSync(join(cwd, "curl"), `#!/bin/bash
set -eu
case "$2" in
  */main/deploy/b1) cp ../deploy/b1 "$4" ;;
  */bundle.txt) cp ../bundle "$4" ;;
  *) cp "../\${2#*\/${sha}/}" "$4" ;;
esac
`, { mode: 0o700 });
  writeFileSync(join(cwd, "systemctl"), "#!/bin/sh\nexit 1\n", { mode: 0o700 });
  const env = { PATH: cwd + ":" + process.env.PATH, HOME: cwd };
  const run = () => execFileSync("bash", [new URL("./install.sh", import.meta.url).pathname], { cwd, env, stdio: "pipe" });
  const manifest = `version=1.2.3\nb1admin=${sha}\nimage_api=${digest}\nimage_admin=${digest}\n`;
  writeFileSync(join(cwd, "bundle"), manifest + "image_app=bad\n");
  assert.throws(run, /invalid digest/);
  writeFileSync(join(cwd, "bundle"), manifest + "image_app=" + digest + "\n");
  run();
  const stack = join(cwd, "b1church");
  const cfg = JSON.parse(execFileSync("docker", ["compose", "config", "--format", "json"], { cwd: stack }));
  for (const id of ["api", "b1app", "b1admin"]) assert.ok(cfg.services[id].image.endsWith("@" + digest));
});

test("sudo bootstrap detects the platform and preserves installer arguments", t => {
  const { cwd } = fixture(t);
  const script = readFileSync(new URL("./install.sh", import.meta.url), "utf8");
  const selection = script.slice(script.indexOf("  local ref="), script.indexOf("  if [ \"${1:-}\" = --preview"))
    .replaceAll("/etc/os-release", "./os-release").replaceAll("EUID", "0").replace("cd /opt", "echo /opt");
  const input = `set -eu
pacman() { echo pacman; }
docker() { return 1; }
apt-get() { echo apt-get; }
systemctl() { echo systemctl; }
run() {
${selection}
echo "$@"
}
run "$@"`;
  const run = (id, ...args) => {
    writeFileSync(join(cwd, "os-release"), 'ID="' + id + '"\n');
    return execFileSync("/bin/bash", ["-s", "--", ...args], {
      cwd, input, encoding: "utf8", env: { SUDO_USER: "operator", PATH: cwd }, stdio: "pipe"
    }).trim();
  };
  assert.equal(run("ubuntu"), "/opt\napt-get\napt-get\nsystemctl");
  assert.equal(run("omarchy", "--version", "1.2.3"), "/opt\npacman\nsystemctl\n--version 1.2.3");
  assert.equal(run("ubuntu", "--omarchy"), "/opt\npacman\nsystemctl");
  assert.throws(() => run("other"), /Automatic setup supports/);
});

test("uninstall requires an explicit yes before stopping services", { skip: process.platform !== "linux" }, t => {
  const { cwd } = fixture(t);
  const env = { HOME: cwd, PATH: cwd + ":" + process.env.PATH, SHELL: "/bin/bash" };
  writeFileSync(join(cwd, "systemctl"), '#!/bin/sh\necho systemctl >> calls\n', { mode: 0o700 });
  writeFileSync(join(cwd, "docker"), '#!/bin/sh\nif [ "$1" = compose ]; then echo "$@" >> calls; fi\n', { mode: 0o700 });
  const run = answer => execFileSync("script", ["-qec", "bash deploy/b1 uninstall", "/dev/null"], {
    cwd, env, input: answer + "\n", encoding: "utf8", stdio: "pipe", timeout: 5000
  });
  for (const answer of ["", "n", "STOP"]) {
    assert.throws(() => run(answer), error => error.status === 1 && error.stdout.includes("Cancelled"));
    assert.ok(!existsSync(join(cwd, "calls")));
  }
  for (const answer of ["y", "YES"]) {
    assert.ok(run(answer).includes("Continue with uninstall? [y/N]"));
    assert.equal(readFileSync(join(cwd, "calls"), "utf8"), "systemctl\ncompose down\n");
    rmSync(join(cwd, "calls"));
  }
});

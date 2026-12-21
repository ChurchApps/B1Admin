import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("promotion validates the entire candidate before changing stable", t => {
  const dir = mkdtempSync(join(tmpdir(), "b1promotion-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const digest = "sha256:" + "e".repeat(64);
  const sha = "c".repeat(40);
  const manifest = `version=1.2.3\napi=${sha}\nb1admin=${sha}\nb1app=${sha}\nimage_api=${digest}\nimage_admin=${digest}\nimage_app=${digest}\n`;
  const stub = (name, script) => writeFileSync(join(dir, name), "#!/bin/bash\nset -eu\n" + script, { mode: 0o700 });
  stub("curl", `case "$2" in
  */install.sh) echo "# --managed" > "$4" ;;
  */bundle.txt) cp "$FIXTURE/bundle" "$4" ;;
  *) echo B1_MANAGED=true > "$4" ;;
esac`);
  stub("docker", `if [ "$3" = inspect ]; then
  printf 'Digest: ${digest}\\nPlatform: linux/amd64\\nPlatform: linux/arm64\\n'
else echo "$*" >> "$FIXTURE/log"; fi`);
  stub("gh", 'echo "$*" >> "$FIXTURE/log"');
  const run = (...args) => execFileSync("bash", [new URL("./promote.sh", import.meta.url).pathname, "1.2.3", ...args], {
    env: { PATH: dir + ":" + process.env.PATH, FIXTURE: dir }, stdio: "pipe"
  });
  const log = join(dir, "log");
  writeFileSync(join(dir, "bundle"), manifest.replace("image_app=sha256:e", "image_app=sha256:f"));
  assert.throws(() => run("--promote"), /Digest changed/);
  assert.equal(existsSync(log), false);
  writeFileSync(join(dir, "bundle"), manifest);
  run();
  assert.equal(existsSync(log), false);
  run("--promote");
  const calls = readFileSync(log, "utf8");
  assert.equal(calls.match(/imagetools create/g).length, 3);
  assert.match(calls, /release upload selfhost-channel bundle.txt --clobber/);
});

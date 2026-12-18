// Exercise setup, authentication and the real Caddy-to-systemd route.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

const [, , log, version] = process.argv;
const key = readFileSync(log, "utf8").match(/^http:\/\/localhost\/admin\/#setup=([0-9a-f]{64})$/m)?.[1];
assert(key, "Missing owner link");
const origin = "http://localhost";
async function post(path, body, jwt, headers = {}) {
  const response = await fetch(origin + path, {
    method: "POST", redirect: "error", body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", Origin: origin, ...(jwt ? { Authorization: "Bearer " + jwt } : {}), ...headers }
  });
  assert.equal(response.status, 200, path + " returned " + response.status);
  return response.json();
}
const email = "owner@local.invalid";
const password = randomBytes(24).toString("hex");
const user = await post("/api/membership/users/register", { email, firstName: "Local", lastName: "Owner", appName: "B1" },
  undefined, { Cookie: "b1setup=" + key, "Sec-Fetch-Site": "same-origin" });
assert(user.authGuid && user.mailConfigured === false);
assert((await post("/api/membership/users/setPasswordGuid", { authGuid: user.authGuid, newPassword: password })).success);
const login = await post("/api/membership/users/login", { email, password, appName: "B1" });
const church = await post("/api/membership/churches/add", {
  name: "Church", address1: "1 Main St", city: "Town", state: "MO", zip: "12345", country: "US"
}, login.user.jwt);
const selected = await post("/api/membership/churches/select", { churchId: church.id }, login.user.jwt);
const status = await post("/_b1/status", {}, selected.jwt);
assert.equal(status.version, version);
assert.equal(status.schedule, "03:00");
assert.deepEqual(status.services.sort(), ["api", "b1admin", "b1app", "caddy"]);
console.log("Public install verified owner registration, login, church creation, Admin and backup schedule.");

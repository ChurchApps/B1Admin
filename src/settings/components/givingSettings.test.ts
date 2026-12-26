import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { givingSettingsToSave, givingValues } from "./givingSettings.ts";

const gateway = { provider: "Stripe", payFees: true, currency: "USD", privateKey: "test-only", publicKey: "public", webhookKey: "hook", environment: "production" };

describe("giving settings", () => {
  it("uses provider fees only for unsaved fields and keeps saved zeroes", () => {
    const settings = new Map([["flatRateCC", { value: "0" }], ["transFeeKFACH", { value: "0" }]]);
    const values = givingValues(settings, { fixed: 0.5, percent: 1.95 });
    assert.equal(values.flatRateCC, "0");
    assert.equal(values.transFeeCC, "1.95");
    assert.equal(values.transFeeKFACH, "0");
    assert.equal(values.flatRateKFACH, "");
    assert.equal(givingValues(new Map()).flatRateCC, "0.30");
  });

  it("submits only setting fields and preserves existing IDs without mutating the source", () => {
    const row = { id: "setting", keyName: "statementDisclaimer", value: "Previous", public: 1 };
    const settings = new Map([[row.keyName, row]]);
    const values = { ...gateway, ...givingValues(settings), statementDisclaimer: "New" };
    const saved = givingSettingsToSave("church", settings, values);
    assert.deepEqual(saved.find((setting) => setting.id === "setting"), { ...row, value: "New" });
    assert.equal(row.value, "Previous");
    assert.deepEqual(saved.find((setting) => setting.keyName === "currency"), { churchId: "church", keyName: "currency", public: 1, value: "usd" });
    assert.equal(saved.length, 18);
    assert.ok(saved.every((setting) => setting.keyName === "currency" || !(setting.keyName! in gateway)));
    assert.ok(!JSON.stringify(saved).includes(gateway.privateKey));
  });

  it("omits untouched bank fees but supports explicitly clearing one or setting it to zero", () => {
    const settings = new Map([["currency", { value: "usd" }], ["transFeeKFACH", { id: "fee", keyName: "transFeeKFACH", value: "0.50" }]]);
    const values = { ...givingValues(settings), ...gateway, flatRateKFACH: "0", transFeeKFACH: "" };
    const saved = givingSettingsToSave("church", settings, values);
    assert.ok(!saved.some((row) => row.keyName === "currency"));
    assert.equal(saved.find((row) => row.keyName === "flatRateKFACH")?.value, "0");
    assert.equal(saved.find((row) => row.id === "fee")?.value, "");
    const blank = givingSettingsToSave("church", new Map(), { ...gateway, ...givingValues(new Map()) });
    assert.ok(!blank.some((row) => row.keyName?.endsWith("KFACH") || row.keyName?.endsWith("Mobile")));
  });
});

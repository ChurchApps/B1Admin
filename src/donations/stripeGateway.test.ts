import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canImportMissingGifts } from "./stripeGateway.ts";

describe("canImportMissingGifts", () => {
  it("is true when any gateway is Stripe or Kingdom Funding, ignoring case", () => {
    assert.equal(canImportMissingGifts([{ provider: "Stripe" }]), true);
    assert.equal(canImportMissingGifts([{ provider: "stripe" }]), true);
    assert.equal(canImportMissingGifts([{ provider: "kingdomfunding" }]), true);
    assert.equal(canImportMissingGifts([{ provider: "KingdomFunding" }]), true);
    assert.equal(canImportMissingGifts([{ provider: "Paystack" }, { provider: "Stripe" }]), true);
  });

  it("is false for other providers or no gateways", () => {
    assert.equal(canImportMissingGifts([{ provider: "Paystack" }]), false);
    assert.equal(canImportMissingGifts([{ provider: "PayPal" }]), false);
    assert.equal(canImportMissingGifts([{}]), false);
    assert.equal(canImportMissingGifts([]), false);
    assert.equal(canImportMissingGifts(undefined), false);
    assert.equal(canImportMissingGifts(null), false);
  });
});

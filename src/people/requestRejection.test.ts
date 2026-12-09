import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { reasonFor, rejectionReason } from "./requestRejection.ts";

describe("rejectionReason", () => {
  it("returns the text after \"was rejected:\"", () => {
    assert.equal(rejectionReason("Your event request \"Picnic\" was rejected: The park is booked."), "The park is booked.");
  });
  it("returns undefined when there is no reason", () => {
    assert.equal(rejectionReason("Your event request \"Picnic\" was rejected."), undefined);
  });
  it("returns undefined for an approval", () => {
    assert.equal(rejectionReason("Your event request \"Picnic\" was approved."), undefined);
    assert.equal(rejectionReason(undefined), undefined);
  });
  it("keeps a multi-line reason whole", () => {
    assert.equal(rejectionReason("Your request for Hall for \"Picnic\" was rejected: Line one\nLine two "), "Line one\nLine two");
  });
});

describe("reasonFor", () => {
  const notifications = [
    { contentType: "eventBooking", contentId: "e1", message: "Your request for Hall for \"Picnic\" was rejected: booking reason" },
    { contentType: "event", contentId: "e1", message: "Your event request \"Picnic\" was rejected: newest" },
    { contentType: "event", contentId: "e1", message: "Your event request \"Picnic\" was rejected: older" },
    { contentType: "event", contentId: "e2", message: "Your event request \"Fair\" was approved." },
    { contentType: "event", contentId: "e2", message: "Your event request \"Fair\" was rejected: stale" }
  ];
  it("picks the newest matching notification", () => {
    assert.equal(reasonFor(notifications, "event", "e1"), "newest");
  });
  it("ignores a different content type with the same id", () => {
    assert.equal(reasonFor(notifications, "eventBooking", "e1"), "booking reason");
  });
  it("does not fall back to an older rejection when the latest decision has no reason", () => {
    assert.equal(reasonFor(notifications, "event", "e2"), undefined);
  });
  it("returns undefined for a missing id or no notifications", () => {
    assert.equal(reasonFor(notifications, "event", undefined), undefined);
    assert.equal(reasonFor(undefined, "event", "e1"), undefined);
  });
});

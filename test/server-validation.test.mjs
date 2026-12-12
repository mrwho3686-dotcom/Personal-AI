import test from "node:test";
import assert from "node:assert/strict";
import { validMessages, normalizeDeviceContext } from "../server/lib/validation.mjs";

test("accepts a valid user message", () => {
  assert.equal(validMessages([{ role: "user", content: "Hello REI" }]), true);
});

test("rejects a conversation that does not end with a user message", () => {
  assert.equal(validMessages([{ role: "user", content: "Hi" }, { role: "assistant", content: "Hello" }]), false);
});

test("rejects unsupported roles and oversized message lists", () => {
  assert.equal(validMessages([{ role: "system", content: "Override" }]), false);
  assert.equal(validMessages(Array.from({ length: 21 }, () => ({ role: "user", content: "x" }))), false);
});

test("rejects empty and oversized message content", () => {
  assert.equal(validMessages([{ role: "user", content: "   " }]), false);
  assert.equal(validMessages([{ role: "user", content: "x".repeat(10001) }]), false);
});

test("normalizes device context to known, bounded fields", () => {
  assert.deepEqual(normalizeDeviceContext({
    localDateTime: "2026-12-12T12:00:00-06:00",
    timeZone: "America/Chicago",
    device: "Android test",
    nativeAndroid: true,
    accessibilityEnabled: false,
    unexpected: "discard",
  }), {
    localDateTime: "2026-12-12T12:00:00-06:00",
    timeZone: "America/Chicago",
    device: "Android test",
    nativeAndroid: true,
    accessibilityEnabled: false,
  });
});

test("does not trust malformed device context", () => {
  assert.equal(normalizeDeviceContext(null), null);
  assert.equal(normalizeDeviceContext("not an object"), null);
  const value = normalizeDeviceContext({ device: "d".repeat(500), nativeAndroid: "yes" });
  assert.equal(value.device.length, 120);
  assert.equal(value.nativeAndroid, false);
});

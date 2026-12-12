import { test } from "node:test";
import assert from "node:assert/strict";
import { resolvePolicy, PolicyRejection } from "../src/policyEngine";
import { parseUserIntent, buildSystemPrompt } from "../src/parser";
import { parseIntentStrict, type Intent } from "../src/schema";

// The contract now fixes the exact amount of every run when the permission is created. So there is
// no separate "per-run limit": the value stored on-chain IS the amount. These tests pin that down.

const TOKEN = "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d" as const;
const ADDR = "0x90F79bf6EB2c4f870365E785982E1f101E93b906" as const;
const approved = { demo: { savings: ADDR } };
const NOW = new Date("2026-10-27T10:00:00Z");

const intent = (over: Record<string, unknown> = {}): Intent =>
  parseIntentStrict({
    trigger: { type: "schedule", frequency: "weekly", day: "friday" },
    condition: { asset: "USDC", operator: ">", balance: "50" },
    action: { type: "transfer", asset: "USDC", amount: "10" },
    recipientId: "savings",
    maxPerExecution: "10",
    maxPerWindow: "10",
    expiresAt: new Date(Date.now() + 86_400_000 * 30).toISOString(),
    ...over,
  });

test("fixed amount: the value stored on-chain is exactly the amount", () => {
  const p = resolvePolicy("demo", intent(), TOKEN, approved);
  assert.equal(p.amount, 10_000_000n);
  assert.equal(p.maxPerExecution, p.amount);
});

test("fixed amount: a per-run limit ABOVE the amount is refused (it would mean something the contract no longer does)", () => {
  assert.throws(
    () => resolvePolicy("demo", intent({ maxPerExecution: "20", maxPerWindow: "50" }), TOKEN, approved),
    (e: unknown) => e instanceof PolicyRejection && /exactly the same amount every run/.test(e.message) && /\(20\)/.test(e.message) && /\(10\)/.test(e.message)
  );
});

test("fixed amount: a per-run limit BELOW the amount is refused too", () => {
  assert.throws(
    () => resolvePolicy("demo", intent({ maxPerExecution: "5" }), TOKEN, approved),
    (e: unknown) => e instanceof PolicyRejection && /exactly the same amount every run/.test(e.message)
  );
});

test("fixed amount: equal values with different spellings are the same amount", () => {
  const p = resolvePolicy("demo", intent({ maxPerExecution: "10.00", maxPerWindow: "10.0" }), TOKEN, approved);
  assert.equal(p.maxPerExecution, p.amount);
});

test("fixed amount: the weekly cap still cannot be below the amount, with a message that names the amount", () => {
  assert.throws(
    () => resolvePolicy("demo", intent({ maxPerWindow: "5" }), TOKEN, approved),
    (e: unknown) => e instanceof PolicyRejection && /cannot exceed the weekly cap/.test(e.message)
  );
});

const reply = JSON.stringify({
  trigger: { type: "schedule", frequency: "weekly", day: "friday" },
  condition: { asset: "USDC", operator: ">", balance: "50" },
  action: { type: "transfer", asset: "USDC", amount: "10" },
  recipientId: "savings",
  maxPerExecution: "10",
  maxPerWindow: "10",
  expiresAt: "2027-10-27T10:00:00.000Z",
});

test("fixed amount: the plain-language explanation says it sends exactly that amount, not a cap", async () => {
  const r = await parseUserIntent("Every Friday, send $10 to my savings wallet when my balance is above $50.", async () => reply, NOW);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.match(r.explanation, /Sends exactly 10 each run, at most 10 per week/);
    assert.doesNotMatch(r.explanation, /Capped at/);
  }
});

test("fixed amount: the prompt tells the model there is no separate per-run limit", () => {
  const p = buildSystemPrompt(NOW);
  assert.match(p, /maxPerExecution is ALWAYS equal to action\.amount/);
  assert.match(p, /no separate per-run limit/);
});

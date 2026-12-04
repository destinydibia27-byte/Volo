import { test } from "node:test";
import assert from "node:assert/strict";
import { getAddress } from "viem";
import { parseUserIntent, buildSystemPrompt } from "../src/parser";
import {
  PRICE_FEEDS,
  resolvePolicy,
  checkRule,
  formatUsd,
  formatUsdPlain,
  formatUsdCents,
  toUnits,
  PolicyRejection,
  type ResolvedPolicy,
} from "../src/policyEngine";
import { parseIntentStrict, type Intent } from "../src/schema";
import { checkChainState, type Schedulable } from "../src/scheduler";
import { readFeedPrice } from "../src/chain";
import { processAutomation, type WorkerDeps } from "../src/triggerWorker";
import type { AutomationRecord } from "../src/db";

const NOW = new Date("2026-10-27T10:00:00Z");
const USDC = 1_000_000n;
const OWNER = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC" as const;
const TOKEN = "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d" as const;
const ADDR = "0x90F79bf6EB2c4f870365E785982E1f101E93b906" as const;
const FEED = PRICE_FEEDS.ETH.feed;
const PRICE = (usd: number) => BigInt(Math.round(usd * 1e8)); // the feed has 8 decimals

// ---------------------------------------------------------------------------- parser

const reply = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    trigger: { type: "schedule", frequency: "weekly", day: "friday" },
    condition: { asset: "USDC", operator: ">", balance: "50" },
    priceCondition: { asset: "ETH", operator: ">", price: "1700" },
    action: { type: "transfer", asset: "USDC", amount: "10" },
    recipientId: "savings",
    maxPerExecution: "10",
    maxPerWindow: "10",
    expiresAt: "2027-10-27T10:00:00.000Z",
    ...over,
  });
const fake = (text: string) => async () => text;
const TEXT = "Every Friday, send $10 to my savings wallet when my balance is above $50 and ETH is above $1,700.";

test("price: a faithful extraction passes, and the explanation says the price condition plainly", async () => {
  const r = await parseUserIntent(TEXT, fake(reply()), NOW);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.deepEqual(r.intent.priceCondition, { asset: "ETH", operator: ">", price: "1700" });
    assert.match(r.explanation, /IF USDC balance > \$50 AND ETH price > \$1700/);
  }
});

test("price: the order of the two conditions in the sentence does not matter", async () => {
  const t = "Every Friday, send $10 to my savings wallet if ETH is above $1,700 and my balance is above $50.";
  const r = await parseUserIntent(t, fake(reply()), NOW);
  assert.equal(r.ok, true);
});

test("price: abbreviations such as $2k and the word Ethereum are read", async () => {
  const t = "Every Friday, send $10 to my savings wallet when my balance is above $50 and Ethereum is below $2k.";
  const r = await parseUserIntent(t, fake(reply({ priceCondition: { asset: "ETH", operator: "<", price: "2000" } })), NOW);
  assert.equal(r.ok, true);
});

test("price: a rule with no price condition still works, and a model's null means none", async () => {
  const t = "Every Friday, send $10 to my savings wallet when my balance is above $50.";
  const none = JSON.parse(reply());
  delete none.priceCondition;
  const a = await parseUserIntent(t, fake(JSON.stringify(none)), NOW);
  const b = await parseUserIntent(t, fake(reply({ priceCondition: null })), NOW);
  for (const r of [a, b]) {
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.intent.priceCondition, undefined);
  }
});

test("price: a price condition the person never stated is refused", async () => {
  const t = "Every Friday, send $10 to my savings wallet when my balance is above $50.";
  const r = await parseUserIntent(t, fake(reply()), NOW);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.reason, /does not mention ETH/);
});

test("price: a price condition the model DROPPED is refused (it would send with no price check)", async () => {
  const none = JSON.parse(reply());
  delete none.priceCondition;
  const r = await parseUserIntent(TEXT, fake(JSON.stringify(none)), NOW);
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.reason, /could not read a price condition/);
});

test("price: swapping the price and the balance numbers is refused, in either order of writing", async () => {
  const swapped = reply({ condition: { asset: "USDC", operator: ">", balance: "1700" }, priceCondition: { asset: "ETH", operator: ">", price: "50" } });
  const t2 = "Every Friday, send $10 to my savings wallet if ETH is above $1,700 and my balance is above $50.";
  for (const t of [TEXT, t2]) {
    const r = await parseUserIntent(t, fake(swapped), NOW);
    assert.equal(r.ok, false, t);
  }
});

test("price: a price that appears nowhere in the message is refused", async () => {
  const r = await parseUserIntent(TEXT, fake(reply({ priceCondition: { asset: "ETH", operator: ">", price: "2500" } })), NOW);
  assert.equal(r.ok, false);
});

test("price: flipping above into below (or the reverse) is refused", async () => {
  const flipped = await parseUserIntent(TEXT, fake(reply({ priceCondition: { asset: "ETH", operator: "<", price: "1700" } })), NOW);
  assert.equal(flipped.ok, false);
  if (!flipped.ok) assert.match(flipped.reason, /opposite direction/);
  const t = "Every Friday, send $10 to my savings wallet when my balance is above $50 and ETH is below $1,700.";
  const flipped2 = await parseUserIntent(t, fake(reply()), NOW);
  assert.equal(flipped2.ok, false);
});

test("price: '==' is not an allowed price operator, and only ETH is", async () => {
  const eq = await parseUserIntent(TEXT, fake(reply({ priceCondition: { asset: "ETH", operator: "==", price: "1700" } })), NOW);
  assert.equal(eq.ok, false);
  const btc = await parseUserIntent(TEXT, fake(reply({ priceCondition: { asset: "BTC", operator: ">", price: "1700" } })), NOW);
  assert.equal(btc.ok, false);
});

test("price: a price condition with no balance condition is a follow-up question, not a guess", async () => {
  const model = JSON.stringify({ error: "What balance condition should it have as well, for example 'and my balance is above $50'?" });
  const r = await parseUserIntent("Every Friday, send $10 to my savings wallet if ETH is above $1,700.", fake(model), NOW);
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.followUp, true);
});

test("price: the prompt tells the model the rules, with the key optional and never null", () => {
  const p = buildSystemPrompt(NOW);
  assert.match(p, /priceCondition is OPTIONAL/);
  assert.match(p, /never null/);
  assert.match(p, /only the ETH price is supported/);
});

test("price: the schema itself refuses unknown assets, '==' and a non-numeric price", () => {
  const base = JSON.parse(reply());
  for (const bad of [
    { asset: "BTC", operator: ">", price: "1" },
    { asset: "ETH", operator: "==", price: "1" },
    { asset: "ETH", operator: ">", price: "1,700" },
    { asset: "ETH", operator: ">", price: "-5" },
  ]) {
    assert.throws(() => parseIntentStrict({ ...base, priceCondition: bad }));
  }
});

// ---------------------------------------------------------------------------- policy engine

const intent = (priceCondition?: Record<string, unknown>): Intent =>
  parseIntentStrict({
    trigger: { type: "schedule", frequency: "weekly", day: "friday" },
    condition: { asset: "USDC", operator: ">", balance: "50" },
    ...(priceCondition ? { priceCondition } : {}),
    action: { type: "transfer", asset: "USDC", amount: "10" },
    recipientId: "savings",
    maxPerExecution: "10",
    maxPerWindow: "10",
    expiresAt: new Date(Date.now() + 86_400_000 * 30).toISOString(),
  });
const approved = { demo: { savings: ADDR } };

test("price: the feed registry address is a valid checksummed address", () => {
  assert.equal(getAddress(FEED), FEED);
  assert.equal(PRICE_FEEDS.ETH.decimals, 8);
});

test("price: resolvePolicy converts dollars to the feed's units and takes everything else from code", () => {
  const p = resolvePolicy("demo", intent({ asset: "ETH", operator: ">=", price: "1700.5" }), TOKEN, approved);
  assert.deepEqual(p.price, {
    asset: "ETH",
    feed: FEED,
    op: 1, // GTE
    operator: ">=",
    decimals: 8,
    threshold: 170_050_000_000n,
    maxAge: 3600,
  });
});

test("price: no price condition means the key is absent from the policy", () => {
  const p = resolvePolicy("demo", intent(), TOKEN, approved);
  assert.equal("price" in p, false);
});

test("price: a zero price and a price with too many decimals are refused, never rounded", () => {
  assert.throws(() => resolvePolicy("demo", intent({ asset: "ETH", operator: ">", price: "0" }), TOKEN, approved), PolicyRejection);
  assert.throws(() => resolvePolicy("demo", intent({ asset: "ETH", operator: ">", price: "1700.123456789" }), TOKEN, approved), /more than 8 decimal places/);
});

test("price: toUnits keeps the exact USDC wording and formatUsd always shows cents", () => {
  assert.throws(() => toUnits("1.1234567", 6, "USDC"), /more than 6 decimal places, which USDC cannot represent/);
  assert.equal(formatUsd(PRICE(1658.74552475), 8), "1658.74552475");
  assert.equal(formatUsd(PRICE(1700), 8), "1700.00");
  assert.equal(formatUsd(PRICE(0.5), 8), "0.50");
});

test("price: formatUsdPlain drops needless zeros so the number can be typed back into a sentence", () => {
  assert.equal(formatUsdPlain(PRICE(1700), 8), "1700");
  assert.equal(formatUsdPlain(PRICE(1700.5), 8), "1700.5");
  assert.equal(formatUsdPlain(PRICE(0.25), 8), "0.25");
  assert.equal(formatUsdPlain(PRICE(1658.74552475), 8), "1658.74552475");
});

test("price: formatUsdCents rounds a live price to cents for display only", () => {
  assert.equal(formatUsdCents(PRICE(1657.85170579), 8), "1657.85");
  assert.equal(formatUsdCents(PRICE(1657.855), 8), "1657.86");
  assert.equal(formatUsdCents(PRICE(1700), 8), "1700.00");
  assert.equal(formatUsdCents(PRICE(0.004), 8), "0.00");
});

test("price: the warning shows the live price in cents but the threshold exactly", () => {
  const fail = checkRule(priced(), 100n * USDC, ">", 50n * USDC, { answer: PRICE(1657.85170579), ageSeconds: 30 });
  assert.match(fail.warnings.join(" "), /ETH is \$1657\.85 right now.*\(> \$1700\.00\)/);
});

const priced = (): ResolvedPolicy => resolvePolicy("demo", intent({ asset: "ETH", operator: ">", price: "1700" }), TOKEN, approved);

test("price: checkRule reports whether the price condition would pass right now, without blocking", () => {
  const pass = checkRule(priced(), 100n * USDC, ">", 50n * USDC, { answer: PRICE(1800), ageSeconds: 30 });
  assert.equal(pass.currentPriceConditionWouldPass, true);
  assert.equal(pass.wellFormed, true);

  const fail = checkRule(priced(), 100n * USDC, ">", 50n * USDC, { answer: PRICE(1659), ageSeconds: 30 });
  assert.equal(fail.currentPriceConditionWouldPass, false);
  assert.equal(fail.wellFormed, true, "a warning must not block approval");
  assert.match(fail.warnings.join(" "), /ETH is \$1659\.00 right now.*would not pass/);
});

test("price: a stale or unreadable feed is reported as unknown, never as passing", () => {
  const stale = checkRule(priced(), 100n * USDC, ">", 50n * USDC, { answer: PRICE(1800), ageSeconds: 7200 });
  assert.equal(stale.currentPriceConditionWouldPass, null);
  assert.match(stale.warnings.join(" "), /120 minutes old/);
  const gone = checkRule(priced(), 100n * USDC, ">", 50n * USDC, null);
  assert.equal(gone.currentPriceConditionWouldPass, null);
  assert.match(gone.warnings.join(" "), /could not be read/);
});

test("price: for a rule with no price condition the result has no price field at all", () => {
  const r = checkRule(resolvePolicy("demo", intent(), TOKEN, approved), 100n * USDC, ">", 50n * USDC);
  assert.equal("currentPriceConditionWouldPass" in r, false);
});

// ---------------------------------------------------------------------------- worker pre-check

const sched = (over: Partial<Schedulable> = {}): Schedulable => ({
  status: "active",
  trigger: { day: "friday" },
  condition: { operator: ">", thresholdBaseUnits: (50n * USDC).toString() },
  price: { operator: ">", thresholdUnits: PRICE(1700).toString(), maxAgeSeconds: 3600 },
  amountBaseUnits: (10n * USDC).toString(),
  timezone: "UTC",
  expiresAt: 4102444800,
  ...over,
});
const snap = (price: { answer: bigint; ageSeconds: number } | null | undefined) => ({ balance: 100n * USDC, allowance: 100n * USDC, price });

test("price: the worker goes only when the price condition holds", () => {
  assert.deepEqual(checkChainState(sched(), snap({ answer: PRICE(1800), ageSeconds: 30 })), { go: true });
  assert.deepEqual(checkChainState(sched(), snap({ answer: PRICE(1700), ageSeconds: 30 })), { go: false, reason: "price condition not met" }); // ">" is strict
  assert.deepEqual(checkChainState(sched(), snap({ answer: PRICE(1500), ageSeconds: 30 })), { go: false, reason: "price condition not met" });
});

test("price: the worker will not send on an unreadable, missing or stale price", () => {
  assert.deepEqual(checkChainState(sched(), snap(null)), { go: false, reason: "price could not be read" });
  assert.deepEqual(checkChainState(sched(), snap(undefined)), { go: false, reason: "price could not be read" });
  assert.deepEqual(checkChainState(sched(), snap({ answer: PRICE(1800), ageSeconds: 4000 })), { go: false, reason: "price feed is stale" });
});

test("price: the worker keeps a one-minute margin so it never sends into a refusal at the age limit", () => {
  assert.equal(checkChainState(sched(), snap({ answer: PRICE(1800), ageSeconds: 3600 - 120 })).go, true);
  assert.equal(checkChainState(sched(), snap({ answer: PRICE(1800), ageSeconds: 3600 - 30 })).go, false);
});

test("price: a rule without a price condition ignores the price reading entirely", () => {
  const plain = sched({ price: undefined });
  assert.deepEqual(checkChainState(plain, snap(null)), { go: true });
  assert.deepEqual(checkChainState(plain, { balance: 100n * USDC, allowance: 100n * USDC }), { go: true });
});

const FRI = new Date("2026-10-02T12:00:00Z");
const rec = (o: Partial<AutomationRecord> = {}): AutomationRecord => ({
  id: "demo-0",
  onchainId: "0",
  userId: "demo",
  label: "Weekly savings",
  recipientLabel: "savings",
  amountBaseUnits: (10n * USDC).toString(),
  owner: OWNER,
  asset: TOKEN,
  trigger: { day: "friday" },
  condition: { operator: ">", thresholdBaseUnits: (50n * USDC).toString() },
  price: { asset: "ETH", feed: FEED, operator: ">", thresholdUnits: PRICE(1700).toString(), decimals: 8, maxAgeSeconds: 3600 },
  timezone: "UTC",
  expiresAt: 4102444800,
  status: "active",
  createdAt: "2026-09-28T00:00:00Z",
  ...o,
});

function harness(reading: { answer: bigint; ageSeconds: number } | null | "none") {
  const calls = { execute: 0, price: [] as string[] };
  const deps: WorkerDeps = {
    now: () => FRI,
    listActive: async () => [],
    update: async (_id, fn) => { fn(records[0]); return records[0]; },
    readBalance: async () => 100n * USDC,
    readAllowance: async () => 100n * USDC,
    readPrice: reading === "none" ? undefined : async (feed) => { calls.price.push(feed); return reading; },
    execute: async () => { calls.execute++; return { hash: "0xabc", outcome: { status: "success", amount: 10n * USDC } }; },
    log: () => {},
  };
  const records = [rec()];
  return { deps, calls, records };
}

test("price: the worker sends when the price holds, reading the feed named in the record", async () => {
  const h = harness({ answer: PRICE(1800), ageSeconds: 30 });
  const r = await processAutomation(h.records[0], h.deps);
  assert.equal(r.acted, true);
  assert.equal(h.calls.execute, 1);
  assert.deepEqual(h.calls.price, [FEED]);
});

test("price: the worker does NOT send when the price condition is not met, and tries again next poll", async () => {
  const h = harness({ answer: PRICE(1500), ageSeconds: 30 });
  const r = await processAutomation(h.records[0], h.deps);
  assert.deepEqual(r, { acted: false, reason: "price condition not met" });
  assert.equal(h.calls.execute, 0);
  assert.equal(h.records[0].run, undefined, "nothing recorded, so a later poll can still send today");
});

test("price: the worker does NOT send when no price reader is available at all", async () => {
  const h = harness("none");
  const r = await processAutomation(h.records[0], h.deps);
  assert.deepEqual(r, { acted: false, reason: "price could not be read" });
  assert.equal(h.calls.execute, 0);
});

// ---------------------------------------------------------------------------- feed reader

const clientReturning = (r: unknown) => ({ readContract: async () => r });

test("price: readFeedPrice reports the answer and its age", async () => {
  const now = 1_800_000_000;
  const got = await readFeedPrice(clientReturning([1n, PRICE(1659), 1n, BigInt(now - 30), 1n]), FEED, now);
  assert.deepEqual(got, { answer: PRICE(1659), ageSeconds: 30 });
});

test("price: readFeedPrice returns null for what the contract also refuses (zero or negative price, no update time, a failing feed)", async () => {
  const now = 1_800_000_000;
  assert.equal(await readFeedPrice(clientReturning([1n, 0n, 1n, BigInt(now), 1n]), FEED, now), null);
  assert.equal(await readFeedPrice(clientReturning([1n, -5n, 1n, BigInt(now), 1n]), FEED, now), null);
  assert.equal(await readFeedPrice(clientReturning([1n, PRICE(1659), 1n, 0n, 1n]), FEED, now), null);
  assert.equal(await readFeedPrice({ readContract: async () => { throw new Error("rpc down"); } }, FEED, now), null);
});

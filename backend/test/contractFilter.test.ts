import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  saveAutomation,
  listAutomationsForUser,
  listActiveAutomations,
  getAutomationById,
  belongsToCurrentContract,
  LEGACY_CONTRACT,
  type AutomationRecord,
} from "../src/db";

// A rule's on-chain id only means something on ITS contract. After moving to a new contract, records from
// the old one must not be listed, executed or compared with the new contract's permissions (ids restart at 0).

const OLD = LEGACY_CONTRACT;
const NEW = "0x733B5EA2e689839e31551EB129AeB5917BE990A1";

const rec = (id: string, over: Partial<AutomationRecord> = {}): AutomationRecord => ({
  id, onchainId: "0", userId: "demo", label: "Test", recipientLabel: "savings",
  amountBaseUnits: "1000000", owner: "0x01aD5f069a436f67fDCED12babE12CD9e2C19BB1",
  asset: "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d",
  trigger: { day: "friday" }, condition: { operator: ">", thresholdBaseUnits: "1000000" },
  timezone: "UTC", expiresAt: 1_900_000_000, status: "active", createdAt: new Date().toISOString(),
  ...over,
});

const saved = { contract: process.env.PULSE_CONTRACT_ADDRESS, db: process.env.PULSE_DB_PATH, sb: process.env.SUPABASE_URL };

beforeEach(async () => {
  delete process.env.SUPABASE_URL;
  process.env.PULSE_DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "volo-contract-")), "automations.json");
  // one record from before the field existed, one on the old contract, one on the new contract
  await saveAutomation(rec("legacy-0"));
  await saveAutomation(rec("old-1", { contract: OLD as `0x${string}`, onchainId: "1" }));
  await saveAutomation(rec("new-0", { contract: NEW as `0x${string}`, onchainId: "0" }));
});

afterEach(() => {
  for (const [k, v] of [["PULSE_CONTRACT_ADDRESS", saved.contract], ["PULSE_DB_PATH", saved.db], ["SUPABASE_URL", saved.sb]] as const) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

const ids = (rs: AutomationRecord[]) => rs.map((r) => r.id).sort();

test("on the new contract only the new contract's rules are visible", async () => {
  process.env.PULSE_CONTRACT_ADDRESS = NEW;
  assert.deepEqual(ids(await listAutomationsForUser("demo")), ["new-0"]);
  assert.deepEqual(ids(await listActiveAutomations()), ["new-0"]);
  assert.equal((await getAutomationById("new-0"))?.id, "new-0");
});

test("old rules cannot be fetched by id on the new contract (no stale detail pages, no executing them)", async () => {
  process.env.PULSE_CONTRACT_ADDRESS = NEW;
  assert.equal(await getAutomationById("old-1"), undefined);
  assert.equal(await getAutomationById("legacy-0"), undefined);
});

test("while the old contract is still in use, old and legacy records stay visible and new ones do not", async () => {
  process.env.PULSE_CONTRACT_ADDRESS = OLD;
  assert.deepEqual(ids(await listAutomationsForUser("demo")), ["legacy-0", "old-1"]);
  assert.deepEqual(ids(await listActiveAutomations()), ["legacy-0", "old-1"]);
});

test("a record with no contract field counts as the first deployment", () => {
  assert.equal(belongsToCurrentContract({}, OLD.toLowerCase()), true);
  assert.equal(belongsToCurrentContract({}, NEW.toLowerCase()), false);
});

test("addresses compare regardless of capitalisation", async () => {
  process.env.PULSE_CONTRACT_ADDRESS = NEW.toLowerCase();
  assert.deepEqual(ids(await listAutomationsForUser("demo")), ["new-0"]);
  process.env.PULSE_CONTRACT_ADDRESS = `  ${NEW.toUpperCase().replace("0X", "0x")}  `;
  assert.deepEqual(ids(await listAutomationsForUser("demo")), ["new-0"]);
});

test("with no contract configured (tests, mock mode) nothing is filtered", async () => {
  delete process.env.PULSE_CONTRACT_ADDRESS;
  assert.deepEqual(ids(await listAutomationsForUser("demo")), ["legacy-0", "new-0", "old-1"]);
  assert.equal(belongsToCurrentContract({ contract: NEW }, undefined), true);
});

test("a record that is cancelled but belongs to another contract is still hidden (no 'sync' nags against someone else's permission)", async () => {
  await saveAutomation(rec("old-2", { contract: OLD as `0x${string}`, onchainId: "2", status: "cancelled" }));
  process.env.PULSE_CONTRACT_ADDRESS = NEW;
  assert.deepEqual(ids(await listAutomationsForUser("demo")), ["new-0"]);
});

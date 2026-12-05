import { Intent } from "./schema";

/**
 * A user's pre-approved recipient addresses, keyed by the label they use
 * in natural language ("savings" -> 0x...). The parser can only ever
 * reference a label (recipientId); it never sees or invents a raw address.
 * In a real build this comes from a DB row the user set up out-of-band
 * (e.g. when they first connect a "savings wallet").
 */
export interface ApprovedRecipients {
  [userId: string]: { [label: string]: `0x${string}` };
}

export interface ResolvedPolicy {
  asset: `0x${string}`; // USDC token address on the target chain
  recipient: `0x${string}`;
  amount: bigint; // what each run sends, exactly
  maxPerExecution: bigint; // in token base units. Always equal to `amount`: it is stored on-chain as the fixed amount of every run
  maxPerWindow: bigint;
  windowSeconds: number; // 7 * 24 * 60 * 60 for weekly
  expiresAt: number; // unix seconds
  weekday: number; // on-chain weekday, 0 = Sunday .. 6 = Saturday, in UTC (see ONCHAIN_WEEKDAY)
  conditionOp: number; // on-chain Op enum index (see ONCHAIN_OP)
  conditionThreshold: bigint; // balance threshold in token base units
  /** Present only for a rule with a price condition. All of it comes from PRICE_FEEDS + the schema, never free text. */
  price?: {
    asset: "ETH";
    feed: `0x${string}`;
    op: number; // on-chain Op enum index (see ONCHAIN_OP)
    operator: PriceOperator;
    decimals: number; // the feed's own decimals
    threshold: bigint; // in the feed's decimals
    maxAge: number; // seconds; an older price makes the contract refuse the run
  };
}

export type PriceOperator = NonNullable<Intent["priceCondition"]>["operator"];

/**
 * The only price feeds a rule can use. The model can only name an asset from this list. The feed
 * address, decimals and maximum price age are fixed here, so no text can point a rule at some other
 * contract. Addresses are Chainlink data feeds on Arbitrum Sepolia, checked on-chain (description
 * "ETH / USD", 8 decimals) before being added. Revisit every value before any mainnet use.
 */
export const PRICE_FEEDS: Record<
  NonNullable<Intent["priceCondition"]>["asset"],
  { feed: `0x${string}`; decimals: number; maxAgeSeconds: number; pair: string }
> = {
  ETH: {
    feed: "0xd30e2101a97dcbAeBCBC04F14C3f624E67A35165",
    decimals: 8,
    maxAgeSeconds: 60 * 60, // contract allows up to 7 days; a stale price refuses the run, it never sends
    pair: "ETH / USD",
  },
};

export class PolicyRejection extends Error {}

/**
 * On-chain weekday encoding: 0 = Sunday .. 6 = Saturday, evaluated in UTC (the contract has
 * no reliable source of the user's timezone). Typed as an exhaustive Record over the schema's
 * own enum, so adding a day to the schema is a compile error until it is mapped here.
 */
export const ONCHAIN_WEEKDAY: Record<Intent["trigger"]["day"], number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

/**
 * On-chain `Op` enum, in the contract's declaration order: GT, GTE, LT, LTE, EQ. These values
 * are persisted on-chain, so the order can never change. Exhaustive over the schema's operators.
 */
export const ONCHAIN_OP: Record<Intent["condition"]["operator"], number> = {
  ">": 0,
  ">=": 1,
  "<": 2,
  "<=": 3,
  "==": 4,
};

const USDC_DECIMALS = 6;
const WEEK_SECONDS = 7 * 24 * 60 * 60;

/**
 * Turns a validated Intent into contract-ready parameters, enforcing that
 * the recipient is one the user actually pre-approved. This is the hard
 * boundary: nothing after this point can be influenced by free text again.
 */
export function resolvePolicy(
  userId: string,
  intent: Intent,
  usdcAddress: `0x${string}`,
  approved: ApprovedRecipients
): ResolvedPolicy {
  const userRecipients = approved[userId];
  if (!userRecipients) {
    throw new PolicyRejection(`No approved recipients on file for user ${userId}`);
  }
  const recipient = userRecipients[intent.recipientId];
  if (!recipient) {
    throw new PolicyRejection(
      `"${intent.recipientId}" is not a pre-approved recipient. Add it in wallet settings first.`
    );
  }

  const maxPerExecution = toBaseUnits(intent.maxPerExecution);
  const maxPerWindow = toBaseUnits(intent.maxPerWindow);
  const amount = toBaseUnits(intent.action.amount);

  if (amount <= 0n) {
    throw new PolicyRejection("The amount to send must be greater than zero.");
  }
  if (amount !== maxPerExecution) {
    // The contract fixes the exact amount of every run when the permission is created, so there is no
    // separate per-run limit: the value stored on-chain IS the amount. A rule that states a different
    // one would be refused by the contract on every run, so it is refused here instead.
    throw new PolicyRejection(
      `Volo sends exactly the same amount every run, so a separate per-run limit (${intent.maxPerExecution}) that differs from the amount (${intent.action.amount}) is not supported. Leave it out, or make it the same as the amount.`
    );
  }

  if (maxPerExecution > maxPerWindow) {
    throw new PolicyRejection("The amount sent each time cannot exceed the weekly cap.");
  }

  const expiresAt = Math.floor(new Date(intent.expiresAt).getTime() / 1000);
  if (expiresAt <= Math.floor(Date.now() / 1000)) {
    throw new PolicyRejection("Expiration must be in the future.");
  }

  let price: ResolvedPolicy["price"];
  if (intent.priceCondition) {
    const feed = PRICE_FEEDS[intent.priceCondition.asset];
    const threshold = toUnits(intent.priceCondition.price, feed.decimals, `the ${feed.pair} price feed`);
    if (threshold <= 0n) {
      throw new PolicyRejection("The price in your condition must be greater than zero.");
    }
    price = {
      asset: intent.priceCondition.asset,
      feed: feed.feed,
      op: ONCHAIN_OP[intent.priceCondition.operator],
      operator: intent.priceCondition.operator,
      decimals: feed.decimals,
      threshold,
      maxAge: feed.maxAgeSeconds,
    };
  }

  return {
    asset: usdcAddress,
    recipient,
    amount,
    maxPerExecution,
    maxPerWindow,
    windowSeconds: WEEK_SECONDS,
    expiresAt,
    weekday: ONCHAIN_WEEKDAY[intent.trigger.day],
    conditionOp: ONCHAIN_OP[intent.condition.operator],
    conditionThreshold: toBaseUnits(intent.condition.balance),
    ...(price ? { price } : {}), // key absent (not undefined) when there is no price condition
  };
}

/**
 * How many weekly runs one USDC approval should cover. The approval is the token-side spending
 * ceiling, and each run uses part of it up, so an approval sized for a single week made "every
 * Wednesday" work once and then fail until the person came back to renew. Sizing it for several
 * weeks keeps a weekly rule running. It is deliberately a short, readable number of weeks, not
 * "until it expires". The contract still enforces the per-run and weekly caps on every run.
 */
export const APPROVAL_WEEKS = 12;

/** Weeks of runs to approve for: up to APPROVAL_WEEKS, never past the rule's expiry, at least one. */
export function approvalWeeks(expiresAtSeconds: number, nowSeconds: number = Math.floor(Date.now() / 1000)): number {
  const weeksLeft = Math.ceil((expiresAtSeconds - nowSeconds) / WEEK_SECONDS);
  return Math.max(1, Math.min(APPROVAL_WEEKS, weeksLeft));
}

/** The USDC amount (base units) to approve for a rule: its weekly cap times approvalWeeks. */
export function approvalAmount(maxPerWindow: bigint, expiresAtSeconds: number, nowSeconds?: number): bigint {
  return maxPerWindow * BigInt(approvalWeeks(expiresAtSeconds, nowSeconds));
}

/**
 * Decimal string -> USDC base units. Rejects (rather than silently truncating)
 * anything with more precision than the token supports, so a cap the user typed
 * is never quietly changed into a different number.
 */
export function toBaseUnits(decimalString: string): bigint {
  return toUnits(decimalString, USDC_DECIMALS, "USDC");
}

/** Decimal string -> integer units of `decimals`, exact. More decimals than that is rejected, not rounded. */
export function toUnits(decimalString: string, decimals: number, what: string): bigint {
  const [whole, frac = ""] = decimalString.split(".");
  if (frac.length > decimals) {
    throw new PolicyRejection(
      `"${decimalString}" has more than ${decimals} decimal places, which ${what} cannot represent.`
    );
  }
  const paddedFrac = frac.padEnd(decimals, "0");
  return BigInt(whole || "0") * 10n ** BigInt(decimals) + BigInt(paddedFrac || "0");
}

/** A price in the feed's units as plain dollars, always at least two decimals: 170000000000 (8 decimals) -> "1700.00". */
export function formatUsd(units: bigint, decimals: number): string {
  const whole = units / 10n ** BigInt(decimals);
  const frac = (units % 10n ** BigInt(decimals)).toString().padStart(decimals, "0");
  return `${whole}.${frac.replace(/0+$/, "").padEnd(2, "0")}`;
}

export function formatUsdc(baseUnits: bigint): string {
  const whole = baseUnits / 10n ** BigInt(USDC_DECIMALS);
  const frac = (baseUnits % 10n ** BigInt(USDC_DECIMALS)).toString().padStart(USDC_DECIMALS, "0");
  const trimmed = frac.replace(/0+$/, "").padEnd(2, "0");
  return `${whole}.${trimmed}`;
}

/**
 * A live price rounded to cents for display ("$1657.85"). Display only: thresholds the contract
 * enforces are always shown exactly with formatUsd, never rounded.
 */
export function formatUsdCents(units: bigint, decimals: number): string {
  const scale = 10n ** BigInt(decimals);
  const cents = (units * 100n + scale / 2n) / scale;
  return `${cents / 100n}.${(cents % 100n).toString().padStart(2, "0")}`;
}

/** Like formatUsd but without needless zeros, so it can be typed back into a sentence: 1700.00 -> "1700", 1700.50 -> "1700.5". */
export function formatUsdPlain(units: bigint, decimals: number): string {
  const s = formatUsd(units, decimals);
  return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
}

/**
 * "Check rule" — NOT a simulation of the future. It answers: is this policy
 * well-formed, and given the user's balance RIGHT NOW, would the condition pass
 * and could the balance cover one execution? It says nothing about the balance
 * at the actual trigger time (that is unknown until it fires).
 *
 * `issues` are hard problems that should block approval.
 * `warnings` are informational and must NOT block: e.g. a user may legitimately
 * set up an automation before funding the wallet.
 */
export interface RuleCheckResult {
  wellFormed: boolean;
  recipientApproved: boolean;
  currentConditionWouldPass: boolean | null; // null = balance not read
  balanceCoversExecution: boolean | null; // null = balance not read
  /** Only present for a rule with a price condition. null = the feed could not be read just now. */
  currentPriceConditionWouldPass?: boolean | null;
  issues: string[];
  warnings: string[];
}

/** A live read of a price feed: the answer in the feed's decimals and how old it is, in seconds. */
export interface PriceReading {
  answer: bigint;
  ageSeconds: number;
}

export function checkRule(
  policy: ResolvedPolicy,
  currentBalanceBaseUnits: bigint | null,
  conditionOperator: Intent["condition"]["operator"],
  conditionThresholdBaseUnits: bigint,
  /** Pass the feed reading (or null if it failed) for a rule with a price condition. Omit otherwise. */
  priceReading?: PriceReading | null
): RuleCheckResult {
  const issues: string[] = [];
  const warnings: string[] = [];

  if (policy.maxPerExecution <= 0n) issues.push("Per-execution cap must be greater than zero.");
  if (policy.expiresAt <= Math.floor(Date.now() / 1000)) issues.push("Policy is already expired.");

  let currentConditionWouldPass: boolean | null = null;
  let balanceCoversExecution: boolean | null = null;

  if (currentBalanceBaseUnits !== null) {
    currentConditionWouldPass = compare(
      currentBalanceBaseUnits,
      conditionOperator,
      conditionThresholdBaseUnits
    );
    balanceCoversExecution = currentBalanceBaseUnits >= policy.maxPerExecution;
    if (!balanceCoversExecution) {
      warnings.push(
        `Your current balance (${formatUsdc(currentBalanceBaseUnits)} USDC) is below the ` +
          `${formatUsdc(policy.maxPerExecution)} USDC this automation sends, so it would fail right now.`
      );
    }
  }

  let currentPriceConditionWouldPass: boolean | null | undefined;
  if (policy.price && priceReading !== undefined) {
    const { price } = policy;
    const label = `${price.asset} price`;
    if (priceReading === null) {
      currentPriceConditionWouldPass = null;
      warnings.push(`The ${label} could not be read just now, so the price condition was not checked.`);
    } else if (priceReading.ageSeconds > price.maxAge) {
      // The contract refuses a run on a price older than this, so say so instead of guessing.
      currentPriceConditionWouldPass = null;
      warnings.push(
        `The latest ${label} on this network is ${Math.round(priceReading.ageSeconds / 60)} minutes old, older than the ` +
          `${Math.round(price.maxAge / 60)} minutes a run accepts, so it would be refused right now.`
      );
    } else {
      currentPriceConditionWouldPass = compare(priceReading.answer, price.operator, price.threshold);
      if (!currentPriceConditionWouldPass) {
        warnings.push(
          `${price.asset} is $${formatUsdCents(priceReading.answer, price.decimals)} right now, so your price condition ` +
            `(${price.operator} $${formatUsd(price.threshold, price.decimals)}) would not pass today. This does not block approval.`
        );
      }
    }
  }

  return {
    wellFormed: issues.length === 0,
    recipientApproved: true, // resolvePolicy already threw if not
    currentConditionWouldPass,
    balanceCoversExecution,
    ...(currentPriceConditionWouldPass !== undefined ? { currentPriceConditionWouldPass } : {}),
    issues,
    warnings,
  };
}

export function compare(a: bigint, op: Intent["condition"]["operator"], b: bigint): boolean {
  switch (op) {
    case ">": return a > b;
    case ">=": return a >= b;
    case "<": return a < b;
    case "<=": return a <= b;
    case "==": return a === b;
  }
}

# Volo: current state

Describes where the project stands. Written from reading the code. Test results below are carried over from earlier verified runs and
were not re-run when this file was rewritten.

## What exists

- **Contract** (`contracts/src/PulseAutomation.sol`): per-permission recipient lock, per-run and
  per-window caps, expiry, pause/resume/cancel, and in `execute()` the weekday (UTC), once per UTC
  day, the balance condition and an optional price condition. `createPermission` takes 9 arguments;
  `createPermissionWithPrice` adds a price struct. Rejections emit `ExecutionRejected` and do not revert.
  The weekly window starts at 00:00 UTC.
- **Backend logic** (`backend/src/`): schema, parser with grounding checks, number parsing, policy
  engine (including `PRICE_FEEDS` for ETH / USD), scheduler, worker (with an off-chain price pre-check),
  db (Supabase or JSON file), auth, replay guard, rate limits.
- **App** (`frontend/app/`): chat, review, approve, register, dashboard, automation details, activity,
  welcome, settings. Status is read from the contract next to the app's record, with a signed
  "update the record" repair. Renew and revoke the USDC approval. "Create a changed copy" for edits.
- **Accounts:** a plain wallet, or (when `NEXT_PUBLIC_ZERODEV_PROJECT_ID` is set) a gasless ZeroDev
  smart account as the default. Smart-account signatures are verified by ERC-1271 through the chain
  (`frontend/lib/smartVerify.ts`, fails closed). `useActiveAccount.ts` is the one place that decides
  who the user is and how they sign.
- **Hosting:** one Docker container runs the site and the worker; Supabase for storage on hosts
  without a disk.

## Last verified (earlier runs, not repeated now)

| Check | Result |
|---|---|
| `forge test` | 91 pass (60 core + 31 price) |
| Mutation tests of weekday, once-per-day, condition, window and price logic | all mutants caught |
| `backend` `npm test`, typecheck, `next build` | clean |
| `scripts/sync-shared.sh --check` | in sync |
| Local Anvil end-to-end scripts and a headless-browser run with a stand-in wallet | passed |

## Not verified

- A real wallet's popups and fee estimation, and a long run against live Arbitrum Sepolia.
- Price rules against a real Chainlink feed over time. The ETH / USD feed address was checked on-chain
  (description, 8 decimals, fresh updates) but testnet feeds can be quiet; revisit before mainnet.
- **Which contract is deployed.** The address in `README.md` should be confirmed to be the price-capable
  version. Rules made on an older contract stay on that contract.

## Decisions worth keeping

1. Schedules are UTC, always. The contract has no time zones, so registration ignores the browser's.
2. "Run now (demo)" is not an override. It calls `execute()` and the contract decides. A refused fire
   does not count as the day's run; a fire that sends does.
3. Registration reads the permission back from the chain (weekday, operator, threshold, price) and
   refuses to record anything the chain would not honor.
4. `getPermission` is declared with flat outputs in `abi.ts`; a test parses the Solidity and fails on drift.
5. No custody and no AI authority: the AI fills a form, code checks it, the contract enforces it.

## Environment notes

- Foundry is not persisted in the sandbox. Reinstall, then inside `contracts/`:
  `forge install OpenZeppelin/openzeppelin-contracts@v5.0.2 foundry-rs/forge-std --no-git`
  (`contracts/lib/` is not committed). `via_ir = true` is required.
- Local scripts assume Anvil's clock is the wall clock; running one within a second of UTC midnight can flake.
- Internal names still say Pulse (`PulseAutomation`, env vars, package names, `pulse.pendingIntent`).

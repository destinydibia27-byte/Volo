# Volo

**Tell it what you want in plain English. A smart contract makes sure it only ever does that.**

Volo is an intent layer for onchain automation on Arbitrum. You describe an action, such as *"Every Friday, send $10 to my savings wallet when my balance is above $100."* Volo turns that sentence into a small, fixed rule, shows you exactly what it understood, and only after you approve it in your wallet does a smart contract hold the permission. A worker then runs it on schedule, inside limits the contract enforces on every single run.

> **Unaudited testnet prototype.** Arbitrum Sepolia, test tokens only. Do not use funds you cannot afford to lose.

**Live demo:** https://volo-onarb.onrender.com (needs a wallet on Arbitrum Sepolia with a little test ETH and test USDC)

<p align="center">
  <img src="docs/screenshots/chat-light.png" alt="Volo chat: a sentence turned into a rule, with Review and approve" width="780">
</p>

<p align="center">
  <img src="docs/screenshots/chat-dark-mobile.png" alt="Volo on a phone in dark mode" width="260">
  &nbsp;&nbsp;
  <img src="docs/screenshots/welcome-dark.png" alt="The Welcome page with a live getting-started checklist" width="500">
</p>

## Why it is safe to let an AI near money

The AI never has spending power. It only fills in a form, and three layers each distrust the one before:

1. **The AI reader** turns your sentence into JSON. Its answer is treated as untrusted. It never sees wallets, keys or addresses.
2. **The app checks that answer against your own words.** The amount, the balance condition, the weekday and the recipient must really be in what you wrote, and the amount and balance must not be swapped. Anything else is refused. A recipient is only ever a *name* ("savings"); the address behind it is one you saved yourself.
3. **The contract enforces the limits on every run,** no matter who calls it: the locked recipient, a cap per run and per week, an expiry date, the weekday (UTC), once per day, your balance condition, and an ETH price condition if the rule has one. A buggy or compromised worker cannot send to a new address, send on the wrong day, or exceed your caps.

## What you can do

- **Chat to build a rule.** Numbers are understood however you write them (`$1k`, "ten", "a hundred"), and if something is missing Volo asks, then finishes the rule from your short answer.
- **Add a price condition.** Besides the balance condition, a rule can require the ETH / USD price to be above or below a level. The contract reads the live Chainlink price on every run.
- **Review before anything happens.** You see the exact amounts, caps, schedule (in UTC), recipient address and expiry first, plus what is and is not protected. You are warned if the rule was read by the offline fallback reader or the recipient is the public demo address.
- **Your own recipients.** Each account saves its own named recipients in Settings, with a signature. Nobody else can add or change yours.
- **Wallet or gasless smart account.** With a ZeroDev project configured, the default account is a gasless smart account your wallet controls, and Settings lets you switch back to your plain wallet. Without it, everyone uses their wallet. The two are different addresses, each with its own recipients and automations.
- **Manage from the Dashboard.** Pause, resume, cancel, renew the USDC approval or revoke it, and see every run with a link to its transaction.
- **See the truth on the Details page.** Status is read live from the contract and shown next to the app's record. If they disagree, a banner explains it and offers a signed fix (no transaction). The page also shows what the contract enforces, the approval remaining, and recent run results.
- **Change a rule by copying it.** A permission cannot be edited on-chain, so "Create a changed copy" carries the rule back to the chat as plain text to adjust.
- **Activity and Welcome pages.** Activity lists runs across your automations. Welcome gives a live getting-started checklist.
- **Many users.** Your account address is your identity. Every change is signed by the account that owns it.
- **Light and dark, desktop and phone.** Follows your device, with a switch in the header. Mobile wallets connect through WalletConnect when a project id is set.

## How it fits together

```
sentence ─► AI reader ─► checked rule ─► you review ─► wallet approves ─► contract holds permission
                                                                                  │
                                       worker wakes on schedule ─► contract.execute() re-checks every rule
```

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the step-by-step flow, a map of every file, and every setting.

## Where Volo is now

- **Contract:** weekday (UTC), once per UTC day, the balance condition and an optional ETH price condition are all enforced on-chain. The weekly window starts at 00:00 UTC. 91 Foundry tests pass.
- **App:** chat, review, approve, register, run on schedule, pause, resume, cancel, renew and revoke approval all work, with the redesigned Volo interface, an Activity page and optional gasless smart accounts.
- **Verified so far:** contract and app logic were tested against a local Anvil chain with mock price feeds, and the app flows in a headless browser with a stand-in wallet. A real wallet's popups and fee estimation, and a long run against live Sepolia, are less tested. Expect rough edges.
- **Still a prototype:** unaudited, testnet only, one shared executor wallet and one worker (see Known limits).

## Deployed contract (Arbitrum Sepolia, chain 421614)

| | |
|---|---|
| Volo contract | [`0xc41Ae97Be00287851B0777BCAAbb7Ef07924fF21`](https://sepolia.arbiscan.io/address/0xc41Ae97Be00287851B0777BCAAbb7Ef07924fF21) |
| Test USDC (Circle) | [`0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d`](https://sepolia.arbiscan.io/address/0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d) |

## Built with

Solidity 0.8.24, OpenZeppelin 5 and Foundry for the contract · TypeScript, Next.js 14, Tailwind, wagmi and viem for the app · Groq (`openai/gpt-oss-120b`) for the AI reader, with an offline fallback · Chainlink ETH / USD price feed · ZeroDev (optional gasless smart accounts) and WalletConnect (optional, mobile) · Supabase (Postgres) for storage · Docker on Render for hosting.

## Run it yourself

Needs Node 22. Copy `.env.example` to `.env` and fill it in (every setting is explained in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)).

```bash
cd backend  && npm install
cd frontend && npm install
cd frontend && npm run build && npm run start    # the website, http://localhost:3000
cd backend  && npm run worker                    # the scheduler (a second terminal)
cd backend  && npm run check                     # checks your settings without sending anything
```

Always start the website with `npm run build` and `npm run start`; they load the root `.env`. A plain `next start` does not.

Without a Groq key, Volo uses a basic offline reader that is fine for the examples but can misread wording like "below". Add `GROQ_API_KEY` for the real thing.

## Host it

The `Dockerfile` runs the website and the worker in one container (`scripts/start-hosted.sh`), so it works on any Docker host. On a host with no persistent disk, such as a free Render web service, use Supabase for storage: create a project, run `supabase/schema.sql` in its SQL editor, and set `SUPABASE_URL` and `SUPABASE_SECRET_KEY`. `GET /api/health` reports whether storage, the executor wallet and the AI reader are healthy. On any site other people can reach, set `ENABLE_DEMO_FIRE=false` to switch off the "Run now (demo)" button; the setting is read as "on" unless it is exactly `false`. Setting `NEXT_PUBLIC_ZERODEV_PROJECT_ID` turns on gasless smart accounts, and it is baked in at build time, so rebuild after changing it.

## Tests

```bash
cd contracts && forge test           # the contract (91 Foundry tests)
cd backend  && npm test              # all app logic: parser, grounding, price rules, storage, auth, scheduler, worker
bash scripts/sync-shared.sh --check  # shared files are in sync
cd frontend && npm run build         # types, lint, pages
```

## Known limits

- The contract is unaudited, and Volo runs on a test network only.
- One shared executor wallet sends every user's runs and pays their gas, and one worker process schedules them. If the worker is down, runs do not happen. The contract owner can also change the executor address. Production would use a decentralised keeper network.
- Anyone who knows a wallet address can read its saved recipients and automation records. Wallet sign-in sessions are needed before real money.
- The replay guard for signed requests and the rate limits live in memory, so they reset on restart and work for one server instance only.
- Each run uses part of the USDC approval up. A new approval covers up to 12 weekly runs (fewer if the rule expires sooner); after that it must be renewed from the Details page, or the next run fails. The approval is per wallet and token, so revoking it affects all of that account's automations.
- Schedules are in UTC, because the contract has no time zones. "Friday" starts at 00:00 UTC, which can be a different local day near midnight.
- Price rules: the only supported feed is ETH / USD, and the balance condition is still required. The contract refuses a price older than 1 hour. Testnet feeds can be quiet or differ from the market, so pick demo thresholds near the live price. The offline reader does not understand price conditions. Rules created before the price-capable contract was deployed stay on the old contract.
- Smart-account sign-in uses ERC-1271, which the server checks through the chain. If that check cannot run, the request is refused.

## Roadmap

More price feeds beyond ETH / USD · wallet sign-in sessions (for example Privy) so saved data is private · an event index with The Graph · a keeper network in place of the single worker · shared storage for the replay guard and rate limits · an audit, then mainnet.

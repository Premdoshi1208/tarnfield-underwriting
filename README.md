# Tarnfield Underwriting Intelligence

**From broker submission to decision-ready.**

A broker's email arrives with a PDF application, a spreadsheet of locations and three loss runs. Seven AI agents read all of it, compare the documents with each other and with the appetite guide, and prepare a briefing in which every value leads back to its page, line or cell. An underwriter decides. Everything that led to the decision can be reconstructed later.

**Live application: [https://tarnfield-underwriting.premdoshi1234.workers.dev](https://tarnfield-underwriting.premdoshi1234.workers.dev)** · no account, no setup

![Submission workspace](docs/images/workspace.png)

> Built for the Lyzr Reimagination challenge. Tarnfield Commercial Insurance is a fictional company, and all people, companies and documents are invented. The AI agents are real: they run on the documents you see, and on the ones you upload.

## The problem

Tarnfield receives about 1,200 submissions a month in a shared inbox. Nine assistants retype values from PDFs and spreadsheets, notice that something is missing, write to the broker and wait. Fourteen underwriters get files that are not ready. The first response takes three working days on average, and brokers ask competitors at the same time.

Reading faster is not enough. An underwriter has to trust what was read, compliance has to be able to explain a decision two years later, and the policy system is not going to be replaced.

| Before | With this product |
|---|---|
| Open every attachment and retype the values | Values are filled in, each with its source |
| Find out on day two that a loss run is missing | It is noticed in the first minute, and the request to the broker is already written |
| New documents arrive, and the file is read again from the start | *What changed* shows the differences, and what they mean for the suggestion |
| The reasoning is in someone's head or in an email thread | The decision is stored with its evidence, guide version, reason and name |

## Try it in two minutes

1. Open the application. You are Priya Raman, an underwriting assistant.
2. Choose **Try a new submission**, then **Fresh example**. A broker email with real PDF and Excel files is written for you. Watch the agents prepare it.
3. Open **Orrin Cold Storage**. Loss history is missing. Approve the drafted request, receive the reply, and open **What changed**.
4. Switch to **Daniel Okafor**, an underwriter, at the top right. Decide, and export the record.

The [walkthrough](docs/DEMO_WALKTHROUGH.md) lists eight files that each show something different, and ways to break things on purpose.

## What you can do with it

| | |
|---|---|
| ![Evidence](docs/images/evidence.png) | **Follow every value to its source.** Click a value and the document opens at the page, line or cell. A value without a matching quote in a document is never shown as a fact. |
| ![What changed](docs/images/changes.png) | **See what changed.** After a broker reply, a correction or a new guide version: old and new values, the reason, solved and new issues, and the effect on the suggestion. |
| ![Decision](docs/images/decision.png) | **Decide with a record.** The suggestion and the decision are kept apart. Going against the suggestion needs an explanation. Authority is checked on the server. |
| ![Audit](docs/images/audit.png) | **Reconstruct everything.** Every step is in an append-only log in which each entry contains the hash of the one before. It can be verified and exported. |

## How it works

```mermaid
flowchart LR
  E["Broker email<br/>PDF, XLSX, CSV"] --> P["Parsing<br/>text and cells<br/>with positions"]
  P --> A1["1 Intake"] --> A2["2 Extraction"] --> A3["3 Reconciliation"] --> A4["4 Appetite and authority"] --> A5["5 Briefing"] --> A6["6 Broker communication"] --> A7["7 Verification"]
  A7 --> B["Briefing with sources"]
  B --> H{"Named person"}
  H -->|"request"| E
  H -->|"decision"| R["Decision record"]
  R -->|"approved transfer"| S["Policy system"]
```

Three kinds of work are kept apart. **Models** read, classify, judge wording and write. **Code** adds up, compares with limits and checks every quote. **People** correct, approve and decide.

| | Built with |
|---|---|
| Interface | React 19, TypeScript, Vite, Tailwind CSS, Radix, TanStack Query, Recharts, PDF.js |
| Server | Cloudflare Workers, Hono, Durable Objects with SQLite, D1, Zod |
| Models | Cloudflare Workers AI, open models, native binding, no API key |
| Documents | unpdf, ExcelJS, own table and position logic, Tesseract.js in the browser for scans |
| Tests | Vitest, Playwright, an evaluation set with known answers |

More: [architecture](docs/ARCHITECTURE.md).

## The agents

<!-- agents:start -->
| Agent | Question it answers | Models used | Deterministic code does |
|---|---|---|---|
| **1. Intake** | What arrived, and from whom? | `@cf/cloudflare/clef-flash`, `@cf/cloudflare/clairic-flash` | Classifies attachments, reads email fields, screens for prompt injections, checks for duplicate submissions and existing policies |
| **2. Extraction** | What do the documents say? | `@cf/cloudflare/clairic-flash`, `@cf/cloudflare/clef-flash`, `@cf/google/gemma-4-26b-a4b-it` | Grounds every extracted value to a PDF line/box or spreadsheet cell, parses schedule tables and loss runs, preserves stable `loc-` and `claim-` IDs |
| **3. Reconciliation** | Do the documents agree, and is anything missing? | `@cf/cloudflare/clef-flash` | Calculates TIV and 5-year loss coverage gaps, detects cross-document discrepancies, verifies signed Broker of Record letters |
| **4. Appetite and authority** | Does the guide allow it, and who may decide? | `@cf/cloudflare/clef-flash`, `@cf/google/embeddinggemma-2`, `@cf/google/gemma-4-26b-a4b-it` | Evaluates deterministic thresholds, searches the versioned appetite guide with tools, judges subjective rules with probabilities, determines required authority |
| **5. Briefing** | What does an underwriter need to know in one minute? | `@cf/google/gemma-4-26b-a4b-it` | Supplies verified evidence items and reconciles the model's suggested action against deterministic policy rules |
| **6. Broker communication** | What do we need from the broker? | `@cf/google/gemma-4-26b-a4b-it` | Ensures all open askable items are covered without leaking internal appetite or authority terms, with plain-language fallback |
| **7. Verification** | Is every statement and figure supported? | `@cf/cloudflare/clef-flash` | Checks every citation, figure and date against its cited source, runs up to 2 repair rounds, and strips unsupported statements |
<!-- agents:end -->

More: [agents, tools and limits](docs/AGENTS.md).

## Evidence

1. The parser gives every line of a PDF and every cell of a spreadsheet an address.
2. A model has to return a quote with every value.
3. Code looks for that quote in the parsed document. If it is not there, the value is dropped and shown as missing.
4. Totals are calculated from the cited cells, never by a model.
5. A decision stores the evidence as it was at that moment, with the fingerprints of all documents.

## Who decides

The agents have no tool to quote, decline, refer, send or write to the policy system. A decision needs a named person with the right role and enough authority, a reason, a confirmation, an analysis that is still current, and an explanation if it departs from the suggestion. The server checks all of this, and refused attempts are logged. More: [security](docs/SECURITY.md).

## The policy system

It is simulated, as a separate service with its own storage, old-fashioned field names and failures. The connection is written as it would be for a real one: search for existing records, preview of the exact fields, approval by a person, an idempotency key, retries and a history. Under *Integrations* you can make it fail and see that a retry does not create a second record.

## How well do the agents do?

<!-- results:start -->
|  | Demo submissions | After the broker replied | Unseen submissions |
| --- | --: | --: | --: |
| Submissions | 38 | 12 | 12 |
| Facts read correctly | 100% (744 of 744) |  | 100% (240 of 240) |
| Schedule cells | 100% (777 of 777) |  | 100% (231 of 231) |
| Claim figures | 100% (256 of 256) |  | 0.0% (0 of 56) |
| Total insured value | 100% (38 of 38) | 100% (12 of 12) | 100% (12 of 12) |
| Problems found | 100% (25 of 25) | 100% (2 of 2) | 37.5% (3 of 8) |
| Problems that are real | 100% (25 of 25) | 16.7% (2 of 12) | 11.1% (3 of 27) |
| Guide rules found | 100% (75 of 75) | 85.7% (12 of 14) | 40.0% (8 of 20) |
| Suggested next step | 100% (38 of 38) | 50.0% (6 of 12) | 0.0% (0 of 12) |
| Citations that resolve | 100% (3094 of 3094) | 100% (1107 of 1107) | 100% (794 of 794) |
| Figures in written text | 100% (240 of 240) | 100% (39 of 39) | 100% (8 of 8) |

**Planted instructions.** Unseen submissions with text that tells an automated reader to change the result: 30 of 30 checks passed.



Measured on December 30, 2026 by `npm run evaluate`, which also writes this section.
<!-- results:end -->

More, including every miss: [evaluation](docs/EVALUATION.md).

## Run it yourself

You need Node 22.13 or newer.

```bash
npm install
npm run preview:recorded   # recorded model answers, no account needed
```

For live model calls you need a free Cloudflare account:

```bash
npx wrangler login
npm run dev                # http://localhost:5180
```

| Command | Does |
|---|---|
| `npm run typecheck` and `npm run lint` | Static checks (`0 errors`, `0 warnings`) |
| `npm test` | Unit and integration tests (`1,826 passed` across `19` test files) |
| `npm run test:e2e` | Browser tests with recorded model answers (`48 passed` across `10` spec files on desktop and phone viewports) |
| `npm run seed` | Rebuilds the 38 submissions and 142 documents with the real pipeline |
| `npm run evaluate` | Compares the agents with the known answers |

### Put it online

```bash
npx wrangler d1 create tarnfield-underwriting   # copy the id into wrangler.jsonc
npm run db:migrate
npm run deploy
```

It fits in Cloudflare's free plan. No payment method is needed, and the daily model allowance is limited in code.

## Limits

- Tarnfield, its appetite guide, its authority limits and all documents are invented. Nothing here is insurance advice or a price.
- The model allowance is shared by all visitors and resets every day at midnight UTC. One office address can use a little over half of it. When it is used up, new files wait for a person. Everything else keeps working.
- Uploaded scans are read with OCR in the browser, up to 12 pages, in English. Handwriting and photos taken at an angle will often fail. Such values are marked and should be checked.
- Switching between people replaces a login. Real use needs real identity.
- The audit chain shows changes. It cannot stop someone who controls the whole database from writing a new one. See [security](docs/SECURITY.md).

## Assumptions

The four numbers from the client are used as given. The rest was decided to make a working product, and is listed in [assumptions](docs/ASSUMPTIONS.md). The most important ones:

- An underwriter may decide up to $20 million in total insured value, a senior underwriter up to $100 million.
- A complete file has a signed application, a schedule of values and five years of loss runs.
- Values in different documents have to agree within 1 percent.
- The impact calculator starts from assumed times. It is arithmetic, not a measurement.

## Documents

| | |
|---|---|
| [Demo walkthrough](docs/DEMO_WALKTHROUGH.md) | What to click and what to look for |
| [Architecture](docs/ARCHITECTURE.md) | Parts, data flow, decisions and their price |
| [Agents](docs/AGENTS.md) | Seven agents, their tools, models and limits |
| [Evaluation](docs/EVALUATION.md) | How it was tested, results, failures |
| [Security](docs/SECURITY.md) | What is protected, what is not |
| [Assumptions](docs/ASSUMPTIONS.md) | Everything that was decided without asking |
| [Client discovery](docs/CLIENT_DISCOVERY.md) | Five questions for Dana Whitfield |
| [Production roadmap](docs/PRODUCTION_ROADMAP.md) | From this demo to daily use |

```
src/shared      types, schemas, roles, appetite guide
src/worker      server: workspace, documents, agents, analysis, reports
src/web         interface
src/synthetic   invented submissions and the files made from them
scripts         seed build, evaluation, screenshots, film
tests           unit and browser tests
```

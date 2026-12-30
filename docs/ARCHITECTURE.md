# Architecture

One Cloudflare Worker serves the interface and the API. Behind it, every visitor has a small server of their own: a Durable Object with its own SQLite database, in which files are read, agents run and decisions are recorded.

```mermaid
flowchart LR
  subgraph Browser
    UI["React app<br/>documents, briefing, decisions"]
  end
  subgraph Cloudflare
    W["Worker<br/>origin check, limits, cookie"]
    subgraph WS["Workspace (Durable Object, one per visitor)"]
      API["API and rules"]
      RUN["Run queue"]
      DB[("SQLite<br/>submissions, analyses,<br/>decisions, event chain")]
    end
    PAS["Policy system (Durable Object)<br/>simulated, separate storage"]
    AI["Workers AI<br/>four models"]
    D1[("D1<br/>recorded model answers,<br/>daily usage")]
    S["Static files<br/>app, seeded submissions"]
  end
  UI -->|HTTPS| W --> API
  UI <-->|live progress| API
  API --> DB
  API --> RUN --> AI
  RUN --> D1
  RUN --> DB
  API -->|HTTP, idempotency key| PAS
  API --> S
  W --> S
```

## The idea behind it

Three kinds of work are kept apart, because they fail in different ways.

| | Does | Never does |
|---|---|---|
| **Models** | Read, classify, judge wording, write | Add up, compare with a limit, decide who may decide |
| **Code** | Totals, dates, coverage gaps, thresholds, authority, checking every quote | Guess a value that is not in a document |
| **People** | Correct, approve, decide | Have their decisions made or sent by software |

Everything else in the design follows from this.

## From email to decision

```mermaid
flowchart TB
  A["Broker email and files"] --> B["Parse in code<br/>text with positions, cells with addresses"]
  B --> C["Agents<br/>classify, extract, compare, check, write, verify"]
  C --> D["Analysis, version 1<br/>facts with sources, issues, rules, suggestion"]
  D --> E{"Person"}
  E -->|"approves request"| F["Broker reply"] --> B
  E -->|"corrects a value"| C
  E -->|"decides"| G["Decision with evidence snapshot"]
  G -->|"approves transfer"| H["Policy system"]
  D & E & G & H --> I["Event chain"]
```

An analysis is never changed. New documents, a correction or a new guide version lead to a new analysis with the next number. *What changed* is the difference between two of them, calculated in code.

## Parts

| Path | What it is |
|---|---|
| `src/shared` | The contract: domain types, API schemas, roles, status rules, the appetite guide. Browser and server use the same file for "may this person do this". |
| `src/worker/index.ts` | Entry point. Finds the visitor's workspace, refuses foreign origins, limits the rate. |
| `src/worker/workspace` | The Durable Object: routes, submissions, corrections, correspondence, decisions, tasks, audit chain, run queue, seeds. |
| `src/worker/documents` | PDF, Excel, CSV, email and text to one format, with a position for every line and cell. Finds a quote in a document. |
| `src/worker/analysis` | Insurance logic without models: totals, loss statistics, issues, rules, suggested action, differences, duplicates. |
| `src/worker/ai` | The gateway to the models: limits, retries, timeouts, schema checks, recorded answers. |
| `src/worker/agents` | Seven agents, their tools and the orchestrator. See [AGENTS.md](AGENTS.md). |
| `src/worker/reporting` | PDF report, JSON package, CSV files, metrics. |
| `src/synthetic` | The fictional submissions and the code that turns them into PDF and Excel files. |
| `src/web` | The interface. Also reads scanned pages, because recognition takes seconds of processor time that a visitor's computer has and a free server does not. |
| `scripts` | Builds the seeded history, evaluates the agents, takes screenshots, records the film. |

Server modules know each other through the interfaces in `src/worker/contracts.ts`. That is why the unit tests can replace the models with a script, and why the seed builder can run the real application in Node.

## Decisions and their price

| Decision | Instead of | Why | Price |
|---|---|---|---|
| One Durable Object per visitor | One database with a tenant column | Isolation by construction. Everything that belongs together is changed in one transaction. Far more processor time than a Worker gets on the free plan. | A company with several users needs one shared workspace and row-level rules |
| Runs are database rows, worked on by an alarm | Work inside the request | A closed tab or a restart does not lose a run. It continues and reuses the model calls that had finished. | A little more code than a simple request |
| Small special models for classifying and extracting, a larger one for writing | One large model for everything | Copying a value with its position is cheaper and easier to check than generating it | Four models to watch |
| A fixed order of agents with bounded loops inside | Agents that choose freely what happens next | The same file takes the same path. An auditor can follow it. | Less freedom for unusual files. They go to a person. |
| Rules as data with a check in code | Rules in a prompt | Thresholds are exact, versioned and testable | Each new kind of check needs a small function |
| Seeded history as static files, changes stored on top | Copying 38 submissions for every visitor | A new workspace opens in a fraction of a second and costs almost nothing. The seed cannot be damaged. | Reading combines two sources |
| Seeded analyses made by the real pipeline | Written by hand | What a visitor sees first is what the agents really produced | The build needs model calls. They are recorded, so that a rebuild is free. |
| No framework for agents | A general agent library | About a dozen typed tools and one state machine are easier to read than an abstraction over them | No ready-made integrations |

## Model answers are recorded

Every model call has a key made from the model, the prompt and the content. The answer is stored under it in D1.

- A run in **auto** mode reuses an answer to exactly the same question. That is how an interrupted run continues, and why a correction does not read every document again.
- A run in **live** mode makes every call. New submissions and broker replies use it as long as the daily allowance is less than half used. *Rerun* offers both.
- The interface marks each call as live or reused.

The same recordings let the browser tests run without an account and without spending the allowance.

## Audit chain

Events are numbered. Each contains the hash of the one before it. An event is written in the same transaction as the change it describes, so neither can exist without the other. Triggers in the database refuse to update, delete or replace one. The seeded history is the first part of the chain.

The event about a decision, a correction, an analysis or a guide version contains the hash of that record, so a later change to the record shows as well. A decision stores a snapshot: the fingerprints of all documents, key values with their sources, open issues, triggered rules, the suggestion, and the versions of the analysis and the guide. What this can and cannot prove is in [SECURITY.md](SECURITY.md).

## Policy system

The simulated system is a separate Durable Object with its own storage and an HTTP interface in the style of older software, with field names like `INSD_NM` and `EFF_DT`. The connection behaves as it would with a real one: lookup, a preview of the exact fields, approval by a person, an idempotency key, errors, retries and a history. Replacing it means replacing one client, `src/worker/workspace/policy-client.ts`.

## When something fails

| What | Then |
|---|---|
| A model does not answer or answers badly | Limited retries, then a second model where possible, then that step is marked as failed. The rest continues, the result is marked as partial, and a person takes over. |
| The daily model allowance is used up | Same path, with a message that says so and when it resets |
| The daily allowance for database writes is used up | Reading works. Changes are refused with a message that says when they work again. |
| The object restarts during a run | The alarm starts the run again. Finished calls are reused. |
| A run takes longer than five minutes | It is stopped, tried once more and then marked as failed |
| A file cannot be read | It is named with a reason. The others are used. |
| The policy system does not answer | A transfer is recorded as failed, and trying again uses the same key. A preparation goes on and says that existing policies were not looked up. |
| Two people change a file at once | The second one is asked to reload. Nothing is overwritten. |

## Where to start reading

1. `src/shared/domain.ts`, the vocabulary
2. `src/worker/agents`, how a file is prepared
3. `src/worker/analysis`, what is left to code
4. `src/worker/workspace/decisions.ts`, how a decision is protected
5. `src/worker/workspace/events.ts`, the audit chain

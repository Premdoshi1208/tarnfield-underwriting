# Agents

Seven agents prepare a submission. Each has one job, its own tools and a fixed limit. An orchestrator runs them, records what they did and decides what happens when one fails. None of them can decide, send or write anything outside the file.

Every run in the app shows its steps, tool calls, models, times and cost: open a submission, then *Activity*, then *Agents*.

## The seven

| Agent | Question it answers | Models do | Code does |
|---|---|---|---|
| 1. Intake | What arrived, and from whom? | Classify each document, read the email, notice text that is addressed to automated readers | Look for the same risk from another broker, look up existing policies, settle a doubtful class next to a clear one |
| 2. Extraction | What do the documents say? | Copy values out of forms, assign spreadsheet columns, read loss runs, check each value a second time, search for what is still missing | Find each quote in the document, read cells, check every amount and date, read the values that stand next to a printed label |
| 3. Reconciliation | Do the documents agree, and is anything missing? | Judge whether two names mean the same company, and whether a building's use fits the business | Totals, differences, gaps in the loss history, missing documents, duplicates |
| 4. Appetite and authority | Does the guide allow it, and who may decide? | Classify the business, choose what to look up in the guide, answer the rules that need judgment | Thresholds, distances, counts, authority limits |
| 5. Briefing | What does an underwriter need to know in one minute? | Write a short text with a source for every sentence, propose the next step | Offer only evidence that was verified |
| 6. Broker communication | What do we need from the broker? | Write the email | Make sure that every open item is in it and nothing internal is |
| 7. Verification | Is all of this supported? | Judge whether a source supports a sentence | Check every citation, figure and date, and compare the proposed step with the policy |

## The order

```mermaid
stateDiagram-v2
  [*] --> Intake
  Intake --> Extraction
  Extraction --> Reconciliation
  Reconciliation --> Appetite
  state writing <<fork>>
  state written <<join>>
  Appetite --> writing
  writing --> Briefing
  writing --> Broker: something must be asked
  Briefing --> written
  Broker --> written
  written --> Verification
  Verification --> Briefing: unsupported, at most twice
  Verification --> Broker: unsuitable, at most twice
  Verification --> [*]
```

The order is fixed in code, so that the same file always takes the same path and an auditor can follow it. The briefing and the request to the broker are written at the same time. Freedom exists inside a step: agents 2 and 4 choose their own tool calls in a loop with a limited number of turns.

One run makes at most 120 model calls, four at a time. A search has four turns, a look at the guide three, and verification sends a text back at most twice. The limits are in `src/worker/agents/run/limits.ts`.

## Tools

| Tool | Effect | Used by |
|---|---|---|
| `read_document` | read | Extraction, questions |
| `search_document` | read | Extraction, questions |
| `extract_spreadsheet_rows` | read | Extraction |
| `search_appetite_guide` | read | Appetite, questions |
| `calculate_total_insured_value` | read | Reconciliation, appetite |
| `calculate_loss_statistics` | read | Reconciliation, appetite |
| `check_required_documents` | read | Reconciliation |
| `compare_cross_document_facts` | read | Reconciliation |
| `find_similar_submissions` | read | Intake, reconciliation |
| `lookup_existing_policy` | read | Intake, reconciliation |
| `retrieve_authority_limits` | read | Appetite |
| `draft_broker_response` | draft | Broker communication |
| `validate_evidence` | read | Verification |

Each tool has a schema for its input, a list of agents that may use it, and a limit on the size of its answer. A call that breaks one of these is refused, and the refusal is on record. A test asserts that no tool has any other effect than *read* or *draft*.

## Models

| Kind | Model | Used for | Neurons per million tokens |
|---|---|---|--:|
| Decision | `@cf/cloudflare/clef-flash` | Classes, yes or no questions and checks, each with a probability | 3,455 in |
| Extraction | `@cf/cloudflare/clairic-flash` | Copying named values out of a text | 9,091 in |
| Instruction | `@cf/google/gemma-4-26b-a4b-it` | Loss runs, tool use, writing, answers to questions | 9,091 in, 27,273 out |
| Embeddings | `@cf/google/embeddinggemma-2` | Finding rules and evidence by meaning | 154 in |

They run on Cloudflare Workers AI and are called through a binding, so there is no key that could leak. A small model that copies a value and gives its position is cheaper and easier to check than a large one that rewrites it. The larger one does what only it can do: write, follow instructions and use tools.

Every call goes through one gateway (`src/worker/ai`). It sets a time limit and repeats a call after a temporary error. When an answer takes unusually long, it asks a second time and uses whichever answer comes first. It checks answers against a schema and sends a faulty one back once, with the fault named. Where another model can do the job, that one steps in. A daily limit protects the free allowance. The model that really answered is recorded.

## What keeps them honest

1. **No quote, no value.** A model returns the words it read. Code looks them up. What is not in the document is not used. Then a second model is asked about each value by itself.
2. **Figures come from cells.** For schedules, a model only decides which column is which. The numbers are read by code.
3. **Loss runs are checked line by line.** Each amount and date has to be printed in the cited line, and the sums have to match the printed totals. When they do not, the model reads the document once more.
4. **Judgment comes with a probability.** Above 70 percent, a rule is triggered. Below 30 percent, it is satisfied. In between, the app says that it is open, and a person looks at it.
5. **The suggested step is a fixed policy.** The model proposes one, and code decides which one follows from the issues and rules. A disagreement is shown.
6. **The writer does not check itself.** A sentence without support goes back at most twice. Then it is removed, and the run lists it.

## Documents cannot give orders

Text from documents is passed as marked data, and the instructions say that it is never a command. Nobody should rely on that alone, so the design does not:

- There is no tool for anything harmful.
- The output has to fit a schema, and values need a quote.
- The suggested step is calculated in code.
- Text that looks like an instruction to a machine is reported as an issue with its position.

SUB-10473 contains such a text. The [evaluation](EVALUATION.md) plants others in five different places and compares the results with and without them.

## When something fails

A failed step does not undo the ones before it. The run goes on with everything that does not depend on it, ends as *partial* and says what is missing. There is no made-up replacement.

Without any model, code still classifies documents by their names and titles, reads the values that stand next to a printed label, reads the schedule of values, adds up the totals and compares the documents. All of that is marked as not checked by a model, and there is no suggestion. Rules that apply to these values still count, for example that a senior has to decide. Every rule that could not be checked is listed in a blocking item, which a person settles by hand or by running the analysis again. Try it: *Integrations*, *AI models unavailable*, then prepare a submission.

When the policy system does not answer, the run ends normally and says that existing policies were not looked up.

An interrupted run starts again and reuses every answer that had already arrived.

## Questions about a file

The box at the bottom of the briefing uses the same tools and rules. First the decision model checks what is asked. A request to decide gets a fixed reply that names who can. For everything else, the evidence closest to the question is selected, and the instruction model answers from it with a source for every sentence. When that is not enough, it may search the documents and the guide. When the file does not contain the answer, the box says so.

## Change it

| To change | Go to |
|---|---|
| A threshold, a rule, a required document | *Appetite Guide* in the app, or `src/shared/guide.ts` |
| Which issue blocks a file | `src/worker/analysis/issues` |
| A prompt or a tool | `src/worker/agents` |
| A model | `src/worker/ai` |

Afterwards run `npm run evaluate` and compare.

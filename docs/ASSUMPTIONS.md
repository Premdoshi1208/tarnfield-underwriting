# Assumptions

Tarnfield Commercial Insurance is fictional. Everything below was decided to make a working product possible. None of it comes from a real carrier, regulator or broker.

## Business

| Assumption | Value | Where it lives | If it is wrong |
|---|---|---|---|
| Underwriter authority | $20 million total insured value | Appetite guide PR-01, `src/shared/people.ts` | Publish a new guide version, adjust the person's limit |
| Senior underwriter authority | $60 million | Guide PR-02, `src/shared/people.ts` | Same |
| Rules that ask for a senior | An underwriter can then neither quote nor decline alone, whatever the value | Guide, `src/shared/workflow.ts` | One condition |
| Quoting what the guide excludes | Only a senior underwriter, with a written explanation | `src/shared/workflow.ts` | One condition |
| Required documents | Signed application, schedule of values, loss runs for five years | Guide SR-01, LH-01 | Publish a new guide version |
| Values must reconcile | Within 1 percent | Guide SR-02 | Publish a new guide version |
| First response target | Two working days after receipt | `src/worker/workspace/intake.ts` | One constant |
| Referral goes to | One named senior underwriter, due in one working day | `src/worker/workspace/decisions.ts` | Needs a routing rule |
| Accepting an open item | Any assistant or underwriter, with a written reason | `src/shared/workflow.ts` | One permission |
| Guide changes | Senior underwriter or compliance officer | `src/shared/workflow.ts` | One permission |
| The appetite guide itself | 31 rules, two versions | `src/shared/guide.ts` | Replaced by the client's guide |

The client gave four figures, and they are used as given: about 1,200 submissions a month, nine underwriting assistants, fourteen underwriters, three working days to a first response.

## Impact calculator

The performance page contains a calculator. Its results are arithmetic on assumptions, not a measurement, and the page says so.

| Input | Starting value | Source |
|---|---|---|
| Submissions a month | 1,200 | Client |
| Assistants | 9 | Client |
| Minutes to prepare a file by hand | 55 | Assumption |
| Minutes with a prepared file | 20 | Assumption |
| Share of files prepared this way | 70 percent | Assumption |
| Cost of an assistant hour | $42 | Assumption |

## Data

- All submissions, companies, people, addresses, policies and claims are invented. Email addresses use the reserved `.example` domain.
- The documents are real files (PDF, XLSX, CSV), produced from the invented scenarios. The agents only ever receive the files, never the scenario behind them.
- One loss run is a scan without a text layer. It was rasterized, degraded and read with Tesseract.
- Seeded history is moved to the day a visitor arrives, so that the inbox always looks current. Dates printed on documents do not move.
- Weekly volumes from before the product are generated around the client's averages and labeled as synthetic.

## Product behavior

- Broker emails are never sent. Approving one records it as sent and makes a simulated reply available.
- The policy administration system is a separate service with its own storage, built to behave like an old one. It is not connected to anything real.
- The four people a visitor can act as are fictional. Switching between them replaces a sign-in, which a real deployment would need.
- Each visitor gets a private workspace that expires 30 days after its last use.

## What the assessment asked for and how it was read

- "Real AI agents" was read as: model calls made at run time on the submitted files, with the calls visible in the product. Results are reused only when the input is byte-for-byte the same, and are then labeled as reused.
- "A human makes every decision" was read strictly: the agents have no tool that records a decision, and the server refuses one that does not come from a named person with authority.
- "Works alongside the existing system" was read as: write one approved record, never replace the system of record.

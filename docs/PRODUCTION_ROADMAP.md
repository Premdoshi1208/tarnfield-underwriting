# From this demo to production

What exists today is a working product on invented data, running on free infrastructure. This page says what would have to change before Tarnfield could rely on it, in the order we would do it, and what we would refuse to skip.

## What carries over unchanged

- The rule that agents prepare and people decide, enforced on the server.
- Evidence for every value, and a snapshot of it for every decision.
- The appetite guide as versioned data instead of code.
- The separation between reading documents (models) and checking them (plain code).
- One adapter for the policy system, with preview, approval, retry and protection against duplicates.

## What has to be replaced

| Today | In production | Why |
|---|---|---|
| Four people to switch between | Sign-in through Tarnfield's identity provider, roles from its groups | A decision needs a verified person behind it |
| A private workspace for each visitor | One shared workspace per company, with concurrent editing | Twenty-three people work on the same inbox |
| Invented inbox | Read-only connection to the submissions mailbox | The broker should notice nothing |
| Simulated sending | Outgoing mail through Tarnfield's own mail system, still approved by a person | Replies must come from an address the broker knows |
| Simulated policy system | Adapter for the real one, or a file exchange if it has no interface | See question 4 in [client discovery](CLIENT_DISCOVERY.md) |
| Append-only log in one database | The same log, copied to write-once storage with a retention period | An administrator of the database could otherwise replace the whole chain |
| Free model allowance | Contracted models with a data processing agreement and a fixed region | Submissions contain confidential business data |
| Invented appetite guide | Tarnfield's guide, entered by its owners | Ours is an illustration |
| Alerts in a log | Monitoring with someone on call | An outage during renewals is expensive |

## Phases

### Phase 0: Learn (2 weeks)
Follow ten submissions from the inbox to the first response. Measure where they wait. Collect 200 closed files with personal data removed. Agree on what "correct" means for each field.
**Ends when** there is a baseline that Dana accepts.

### Phase 1: Shadow (6 weeks)
The product reads real submissions but nobody acts on it. Assistants keep working as they do now. Every difference between the two is reviewed.
**Ends when** required fields are right at a rate the underwriters have agreed to in advance, no blocking issue was missed in a sample of 100 files, and every citation in that sample points to the right place.

### Phase 2: Pilot (8 weeks)
Two assistants and three underwriters work in it, for one line of business and a few brokers. The policy system receives approved records in its test environment first, then in production.
**Ends when** time to first response has fallen on the pilot files compared with the baseline, and compliance has reconstructed five decisions from the record without help.

### Phase 3: Rollout (one quarter)
Remaining assistants and underwriters, a few at a time. The old way stays available until a full month has gone by without anyone needing it.

### Afterwards
Renewals, more lines of business, comparison with the expiring policy, and a view for brokers of what is still missing.

Durations are planning estimates and depend on access to people and systems.

## How accuracy stays honest

1. **A test set that grows.** Every correction an assistant makes is a labeled example. New ones are added every month.
2. **No change without a test run.** A new model, prompt or parser only goes live after it has done at least as well on the whole set.
3. **Sampling.** Two files a week are prepared by hand without looking at the result, and compared.
4. **Watching overrides.** If underwriters start departing from suggestions more often, or stop altogether, someone asks why. Both are warnings.

## Things we would refuse to skip

- Shadow running before anyone acts on the output.
- A written agreement on who owns the appetite guide.
- An exit: every record can be exported in an open format, and the team can go back to the old process on the same day.
- Review by legal and compliance of how automated preparation is disclosed, in every state where Tarnfield writes business.

## Rough cost picture

The demo stays inside a free daily allowance. The measured model cost per submission is in the [evaluation](EVALUATION.md). At 1,200 submissions a month, models are a small part of the running cost. Integration, monitoring and the people who keep the test set honest are the large part.

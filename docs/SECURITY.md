# Security and limits

What protects this demo, what does not, and what production would need. Everything in it is synthetic: invented companies, invented people, invented documents. Nothing connects to a real insurance system, and no email is ever sent.

## The boundary that matters most

**Agents prepare. People decide.** This is enforced by structure, not by a prompt.

- The agents get a fixed list of tools. All of them read or draft. There is no tool that decides, sends, assigns or writes to the policy system, so no text in a document can cause it. See [AGENTS.md](AGENTS.md).
- Decisions are made in one file, `src/worker/workspace/decisions.ts`. It accepts a request only from a named person with the right role, and nothing in the agent code can reach it.
- The database refuses to change, delete or replace a decision, an analysis, a correction, a guide version or an event. Triggers do this, whatever the code above them tries.

## Documents are untrusted

Anyone can put anything in a PDF. The product assumes they will.

| Risk | What happens |
|---|---|
| Text that gives instructions to an automated reader | Documents reach the model as clearly marked data. The answer must fit a fixed schema, and every value must be found word for word in the source, or it is dropped. The text itself is reported as an issue. See submission SUB-10473. |
| A value the model invented | Each value needs a quote. Code searches for the quote in the parsed document. A value without a match is not used and shows up as missing. |
| Arithmetic, thresholds, authority | Calculated in code from cited cells. A model never adds up or compares. |
| A broken, encrypted or oversized file | The type is recognized from the content, not the name. Limits on size, pages, cells and unpacked size apply before parsing. The person gets a reason, and the other files are still used. |
| A spreadsheet formula or a script in a document | Nothing in a document is executed. Text is shown as text. Other files are served with a policy that blocks scripts. CSV exports neutralize cells that a spreadsheet would run as a formula. |

A pattern list for planted instructions will miss some of them. That is why it is only used for reporting. The protection is that there is nothing to hijack: no decision tool, no unverified value, no free-form output that code acts on.

## Who can do what

Four demo identities replace a login. Every permission is checked on the server, for each request.

| | Assistant | Underwriter | Senior underwriter | Compliance |
|---|:-:|:-:|:-:|:-:|
| Receive, assign, prepare, correct | ✓ | ✓ | ✓ | |
| Approve a broker request | ✓ | ✓ | ✓ | |
| Quote | | up to $20 million | up to $60 million | |
| Decline | | up to $20 million | ✓ | |
| Refer to a senior | | ✓ | | |
| Publish the appetite guide | | | ✓ | ✓ |
| Add notes | ✓ | ✓ | ✓ | ✓ |
| Read everything, export records | ✓ | ✓ | ✓ | ✓ |

An underwriter also needs a senior to close a file of any size when a rule of the appetite guide asks for one, and to quote a file that the guide excludes. When a preparation did not finish, the rules that were checked still count, and the ones that were not are an open item that has to be acknowledged.

The server also refuses:
- a decision without confirmation, without a reason, or with open items that were not acknowledged
- a decision against the suggestion without an explanation
- a decision on an outdated analysis, or on a file that changed in the meantime
- a confirmation that was already used for another decision. Sending the same one again returns the first result and records nothing new.
- a letter to the broker that was written before the open items or a colleague's wording changed

Every decision that is refused is written to the audit log with the reason.

**These identities are not a login.** Anyone can switch between them. That is deliberate, so that reviewers can see every role, and it is the first thing production has to replace.

## Separation between visitors

- Every visitor gets a workspace of their own, with its own database. The key is 128 random bits in a cookie that scripts cannot read.
- The seeded submissions are read-only files. Changes are stored next to them in the visitor's workspace. *Reset demo* clears that workspace and nothing else.
- A workspace that has not been used for 30 days is deleted.
- Requests from other websites are refused: the origin is checked, and every change needs a header that a foreign form cannot send.

## Audit log

Each event contains the SHA-256 hash of the one before it. *Verify log* recomputes the whole chain. Changing, removing or inserting an event breaks every hash that follows.

The event about a decision, a correction, an analysis or a guide version also contains the hash of that record. *Verify log* compares the two. This shows a record that was changed later. It also shows when the newest events were removed but their records are still there, which the chain alone cannot.

One case stays invisible inside the application: if the newest events had no record of their own, such as a refused attempt, nothing is left that would point to them.

Someone who controls the database and the code could also write a new chain from the beginning. Detecting either case needs a copy that they cannot reach, such as storage with a retention lock, or a hash published elsewhere at regular intervals. This demo has neither. It makes no claim to be a certified archive or to meet a particular regulation.

## Abuse and cost

| Limit | Value |
|---|---|
| Requests for one workspace | 300 a minute |
| New workspaces from one network | 20 a minute |
| One upload | 10 files, 5 MB each, 20 MB together. A request that does not state its size is refused. |
| One submission | 25 files, 40 MB |
| One workspace | 40 new submissions, 100 MB of uploads |
| Model use a day | 2,500 neurons for one workspace, 5,000 for one network, 9,000 for the whole demo. The free allowance is 10,000. |
| Database writes a day | 8,000 rows for one workspace, 30,000 for one network, 85,000 for the whole demo. The free allowance is 100,000. |
| One agent run | 5 minutes, 2 attempts, a fixed number of model calls |

The limits for a network keep one visitor from using up the day for everyone by opening new workspaces. They also mean that people behind one office address share them. The network address is never stored. What is counted is a salted hash that changes every day, and the counts are deleted after 30 days.

When the model allowance is used up, preparation stops with a clear message. Values that can be read without a model stay available, and the file goes to a person. Nothing is made up to fill the gap. When the allowance for writes is used up, everything can still be read, and changes are refused until midnight UTC.

## Secrets

There are none in the repository, because the application needs none. Models, database and storage are reached through bindings that the platform provides to the Worker. The browser never receives a credential, and it never talks to a model directly.

The application's logs contain error codes, routes and a public workspace number. They contain no document text, no personal data and no cookies. The platform's own request logs are switched off, because they would keep network addresses and search terms.

## Privacy

- Text from documents is sent to models that run on Cloudflare's network. No other AI provider is involved.
- Scanned pages are turned into text by Tesseract inside the visitor's browser. No recognition service sees them.
- Answers of the models are kept in a shared cache under a hash of the request, so that the same document does not have to be read twice. Someone would need the identical document to get the same entry. An answer can quote a document, so those from visitors are deleted after 30 days. In production this cache would be separate for each company.
- The upload dialog asks visitors to use made-up information only. Please do.

## Known gaps

1. No real login, no two-person approval, no session timeout.
2. One region and no tested backup. Workspaces are disposable by design.
3. The free plan stores 5 GB. About 50 workspaces filled to their limit of 100 MB would use it up until they expire.
4. The seeded files are public by nature. Anyone with the address can download them.
5. The app may be framed by the challenge's own site, so that reviewers can open it there. Production would allow no frames.
6. No independent penetration test has been done.

What changes for production is in the [roadmap](PRODUCTION_ROADMAP.md).

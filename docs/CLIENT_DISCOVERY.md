# Client discovery: five questions for Dana Whitfield

Dana runs Underwriting Operations at Tarnfield. Each question below was chosen because the answer would change what gets built. The demo could not wait for the answers, so each one has a provisional answer. **Every provisional answer is an assumption**, marked as such, and the last line says how expensive it would be to be wrong.

These questions have not been sent to anyone.

---

## 1. Who is allowed to decide what, and what pushes a file up to a senior?

**Why it matters.** Authority decides who sees a file, who can close it and what the audit record has to prove. It is the first thing a Chief Underwriting Officer will test.

**What we assumed.** An underwriter decides alone up to $20 million total insured value. A senior underwriter quotes up to $60 million. Size is not the only reason to ask a senior. Thirteen other rules in the appetite guide refer a file upwards whatever its value, for example a building within 25 miles of the coast or an open claim with a reserve of $50,000 or more. An underwriter can neither quote nor decline such a file alone.

**What it shaped.** Authority is checked on the server for every decision. A referral creates a task for a named senior underwriter. A refused attempt is written to the audit trail.

**If we are wrong.** Cheap. Limits and thresholds are parameters of the appetite guide. A senior underwriter or compliance officer publishes a new version in the product, and files analyzed under the old one are marked as out of date.

## 2. When an underwriter sends a file back, what is usually missing, and which gaps can they live with?

**Why it matters.** A tool that chases the broker for everything is as annoying as one that misses the loss runs. The line between "stop" and "note it and carry on" is a judgment your underwriters already make.

**What we assumed.** Three documents are always required: a signed application, a schedule of values, and carrier loss runs for five years. A gap in any of these stops the file. So does a difference of more than 1 percent between the insured value on the application and on the schedule. A missing year of construction or an old valuation date is noted, but the file goes on to review.

**What it shaped.** Every open item is blocking, material or minor. Only blocking items change the suggested next step to "request information". The broker email asks for exactly those items and nothing else. An assistant can accept an item with a written reason.

**If we are wrong.** Moderate. Required documents are a guide parameter. Severity per item is a small table in code and needs a developer.

## 3. If you followed one submission from the inbox to the first response, where would it wait?

**Why it matters.** Three working days is mostly waiting, not working. If the wait is for a broker, faster reading does not help. If it is for a free assistant, it does.

**What we assumed.** An assistant spends about 55 minutes per submission opening attachments, typing values into two systems and checking what is missing. Most files wait at least once for the broker. Underwriters lose time finding the page a number came from.

**What it shaped.** Preparation starts from the documents and not from a form. The broker request is drafted as soon as a gap is found. Every number links to the page, line or cell it came from. The performance page shows where open files are waiting and for how long.

**If we are wrong.** The product would still work, but the priorities could change. This is the first thing to measure in a pilot. The impact calculator labels all of its inputs as assumptions and lets you change them.

## 4. How does a record get into your policy administration system today, and who approves it?

**Why it matters.** You asked for something that works alongside the system you have. That could mean a documented interface, a nightly file or a person typing into a green screen. Each one is a different project.

**What we assumed.** The system accepts one record at a time over an internal web interface, uses its own field names and code tables, is sometimes unavailable, and must never receive the same submission twice. Someone approves each write.

**What it shaped.** A person sees the exact record before it is sent. Every request carries a key, so a repeat cannot create a second record. Failures are retried and logged, and can be sent again by hand. The simulated system behaves like a real old one: terse fields, slow answers, occasional outages.

**If we are wrong.** Contained. All of it sits behind one adapter. A nightly file or a screen-automation tool would replace the adapter and leave the workspace as it is.

## 5. The last time someone questioned a declined account, what did they want to see, and what could you not find?

**Why it matters.** "Complete record" means different things to a regulator, an internal auditor and a broker's lawyer. The answer tells us what to keep, for how long, and in which form it has to come out.

**What we assumed.** A reviewer wants to know who decided, with what authority, on which documents, under which version of the guide, what the software had suggested, and why the person agreed or did not. They want it as something they can read (PDF) and something they can check (JSON). Records are kept for the life of the policy plus seven years.

**What it shaped.** Each decision stores a snapshot of the evidence as it stood at that moment. Events can be added but not changed, and are linked by fingerprints so that a change would show. Departures from the suggestion need a written explanation.

**If we are wrong.** Moderate. Adding fields to the record is easy from now on. It cannot be done for past decisions, so this is worth settling before a pilot starts.

---

## What we would ask next

- Which brokers send the most, and do any of them use a form of their own?
- Which lines of business are out of scope for a first release?
- Where may submission data be stored and processed, and does your information security team have a list of approved AI providers?
- Do you have a sample of closed files that we could use, with personal data removed, to measure accuracy before anyone relies on it?
- Who would own the appetite guide in the product: underwriting, compliance or both?

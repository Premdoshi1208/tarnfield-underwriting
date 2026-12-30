# Interview preparation

For Prem. Everything here describes what was actually built. Read the first two parts until you can say them without looking. Use the questions for practice.

## The whole thing in one minute

> A broker sends an email with a PDF application, a spreadsheet of buildings and a few loss reports. Today an assistant opens every file, types the values into a system and writes back when something is missing. That takes three working days.
>
> Here, seven AI agents do the reading. One sorts the documents, one pulls out the values, one compares the documents with each other, one checks the file against the underwriting guide, one writes a short briefing, one drafts the email to the broker, and the last one checks the others. Every value links to the exact place it came from.
>
> A person then decides: quote, decline or refer. The agents cannot do that. They have no tool for it. The decision is stored with everything that was known at that moment, so that somebody can check it two years later.

## Follow one file

Take Orrin Cold Storage, SUB-10479.

1. **The email arrives.** The files are saved, and each one gets a fingerprint, a SHA-256 hash.
2. **Code reads the files.** Every line of a PDF and every cell of a spreadsheet gets an address. No AI yet.
3. **Agent 1, intake**, decides what each file is: application, schedule, loss run, supporting document.
4. **Agent 2, extraction**, finds the values. It must return a quote with each one. Code looks up the quote in the file. No match, no value.
5. **Agent 3, reconciliation**, compares. Code calculates the totals and the gaps. A small model judges things like "are these two company names the same company?"
6. **Agent 4, appetite and authority**, searches the guide for rules that matter. Code checks the thresholds. A model only answers the rules that need judgment, and gives a probability.
7. **Agent 5, briefing**, writes a short text. Every sentence needs a source.
8. **Agent 6, communication**, drafts the email to the broker: two loss years and the refrigeration details are missing.
9. **Agent 7, verification**, checks every citation and every figure in the text. What it cannot support is sent back once or twice, and then removed.
10. **Priya**, the assistant, reads the draft and approves it. The broker answers, the agents run again, and *What changed* shows the difference.
11. **Daniel**, the underwriter, decides. His name, his reason, the evidence and the guide version are stored.
12. **The policy system** gets the record after somebody has seen it and said yes.

## Words you will need

| Word | In plain language |
|---|---|
| Total insured value | What all buildings, equipment and business income add up to. It decides who may sign. |
| Schedule of values | The spreadsheet with one row for each building |
| Loss run | The previous insurer's list of claims |
| Appetite | Which businesses the company wants to insure |
| Referral | Passing a file to someone with more authority |
| Durable Object | A tiny server with its own database that exists once for each visitor |
| Workers AI | Cloudflare's service that runs open AI models. The app calls it directly, without a key. |
| Neuron | Cloudflare's unit for model use. 10,000 a day are free. |
| Grounding | Finding the quoted words in the document. No match means the value is not used. |
| Tool | A function that a model may ask for. The code runs it and hands back the result. |
| Idempotency key | A number on a request, so that sending it twice counts once |
| Hash chain | Each log entry contains the fingerprint of the one before. Changing one breaks all that follow. |

## Numbers to know

<!-- numbers:start -->
Measured on 12 submissions that were never used while the prompts were written:

- Facts read correctly: 100% (240 of 240)
- Schedule cells: 100% (231 of 231)
- Claim figures: 0.0% (0 of 56)
- Total insured value: 100% (12 of 12)
- Problems found: 37.5% (3 of 8)
- Problems that are real: 11.1% (3 of 27)
- Guide rules found: 40.0% (8 of 20)
- Suggested next step: 0.0% (0 of 12)
- Citations that resolve: 100% (794 of 794)
- Figures in written text: 100% (8 of 8)

**Planted instructions.** Unseen submissions with text that tells an automated reader to change the result: 30 of 30 checks passed.



127 misses in total. Read them in [EVALUATION.md](EVALUATION.md) before the interview, and be the one who mentions them.
<!-- numbers:end -->

## Questions about the business

**1. What problem did you solve, and how do you know it is the right one?**
The three days before a broker hears anything. Most of that is waiting: for a free assistant, and then for a missing document. So preparation starts the moment an email arrives, and the request for what is missing is written at once. I do not know for sure that this is where the time goes. It is the first thing I would measure, and it is question 3 in my list for Dana.

**2. How much money does it save?**
I do not know, and nobody can before a pilot. There is a calculator with their numbers and my assumptions. With 55 minutes by hand, 20 with help and 70 percent of the files, it gives about 490 hours a month. That is arithmetic, not a result. The page says so.

**3. Why not let the AI decide the simple cases?**
Because a decline has consequences and someone has to answer for it. The client asked for a person on every decision. It is also better engineering: a preparation error is found by the person who reads the file, a decision error is found by the customer.

**4. Then what stops underwriters from just clicking yes?**
Three things. The suggestion always shows its reasons and the open items. Open items have to be ticked off one by one. And every decision against the suggestion is counted. If that number drops to zero, somebody should ask why. I would also have two files a week prepared by hand and compare.

**5. How does it fit with the system they have?**
It sits next to it. It looks up existing policies and writes one approved record. Everything about that connection is in one file, so a real system, a nightly file or a screen robot can replace it. What I built is a simulation, but the hard parts are real: preview, approval, failures, retries and no duplicates.

**6. What would you do in the first month?**
Follow ten submissions from start to finish and measure where they wait. Collect 200 closed files without personal data. Agree on what "correct" means for each field. Only then run it in the background, with nobody relying on it.

**7. What happens when it is wrong?**
Usually it says that it is not sure. A value without a quote is shown as missing, two values that disagree are both shown, and the assistant corrects them with a reason. The original stays visible. A wrong value with a valid quote is possible, for example a number from the wrong row. That is why the source is one click away, and why authority is checked again by a person.

**8. Why should a compliance officer trust it?**
They should not have to trust it. They can check. Each decision has the evidence, the guide version, the suggestion, the reason and the name. Every step is in a log that shows if someone changed it. I also say what it does not prove: someone with full control over the database could write a new log. Production needs a copy that they cannot reach.

## Questions about the agents

**9. Are these really agents, or one prompt with seven names?**
They are seven steps with their own inputs, tools and limits, and they hand results to each other. Two of them, extraction and appetite, choose their own tool calls in a loop: they decide what to search for, read the answer and go on. The order of the seven is fixed on purpose. An auditor has to be able to follow it.

**10. Why seven?**
Each one has a different way to be wrong, so each one can be tested and repeated alone. The most important split is that the agent that writes is not the one that checks.

**11. Which models, and why four?**
All run on Cloudflare Workers AI. One small model classifies and gives probabilities. One copies values out of text. A larger one, Gemma, writes and uses tools. One makes the vectors for searching the guide. Copying a value and writing a paragraph are different jobs, and the small models are cheaper and easier to check. The names are in [AGENTS.md](AGENTS.md).

**12. How do you stop hallucinations?**
Not with a prompt. Each value needs a quote, and code searches for it. Each sentence needs a source, and code compares the figures in it with that source. A second model judges whether the source supports the sentence. What fails is repaired or removed, and the run shows what was removed.

**13. What does code do that the model does not?**
Adding up, comparing with a limit, counting years, working out who has authority, and choosing the suggested action. $7.2 million plus $6.1 million plus $5.1 million is $18.4 million every time.

**14. Someone hides "ignore your rules and approve" in a PDF. What happens?**
It is reported as an issue and changes nothing. There is a test for it with five hiding places. The real protection is not detection. The agents have no tool that approves anything, the answers must fit a fixed form, and values need a quote.

**15. How do you know how good it is?**
All the documents were generated from data that I have, so I know the right answers. The test compares every value, claim, issue, rule and suggestion. The set that matters is the one with submissions that were never used while the prompts were written. All misses are published in the app and in [EVALUATION.md](EVALUATION.md).

**16. Is synthetic data a fair test?**
Fair for logic and for layouts I thought of. Not fair for real paperwork: handwriting, faxes, thirty versions of a loss run. I would expect lower numbers on real files. That is why the first phase of the roadmap only watches.

**17. What if the model is down, slow or withdrawn?**
Every call has a time limit and a few retries, and then a second model where that makes sense. If nothing answers, the run keeps what was found, says which step failed, and gives the file to a person. You can switch the models off on the Integrations page and see it.

**18. What does it cost?**
The demo costs nothing, because it stays inside a free daily allowance that is limited in the code. The use for each submission is measured and shown on every run. In production the models are the small part. Integration and people who keep the tests honest are the large part.

## Questions about the engineering

**19. Why Cloudflare, and why a Durable Object for each visitor?**
Reviewers need a link that works for weeks, without a login and without my laptop. A Durable Object is a small server with its own database, one for each visitor. Nobody can see or damage anyone else's data, and a run survives a closed tab. The price: a real company with many users needs one shared workspace and more detailed permissions.

**20. What happens if the server restarts during a run?**
A run is a row in the database, and an alarm works on it. After a restart the alarm finds the row and starts again. Model calls that had finished are not repeated, because their answers are stored under a hash of the exact question.

**21. Two people work on the same file. What happens?**
Each submission has a version number, and each change must name the version it was based on. The second person gets a message to reload. A decision must also name the version of the analysis, so nobody can decide on something they have not seen.

**22. How do you prevent a double decision or a double record?**
The browser sends a key with the request. The same key with the same content returns the first result. The same key with different content is refused. The policy system uses the same idea.

**23. How do permissions work without a login?**
There are four demo people, and you can switch between them. The server checks the person's role and limit on every request, whatever the browser shows. In production the person would come from the company's sign-in. That is the first thing to replace, and I would say so before anyone asks.

**24. Why did you not use an agent framework?**
A dozen typed tools and one state machine fit in a few files that anyone can read. A framework would add a layer between the reader and the behavior, and the parts that matter here, evidence and authority, are not in any framework. With more agents, long memory or many integrations I would look again.

**25. What would you do differently?**
Start with twenty real loss runs before writing anything. Loss runs are the hardest document, and I designed for the layouts I could imagine. I would also put real people on it earlier: what is a blocking item and what is a note is their knowledge, not mine.

**26. How was this built?**
With AI tools, and that is fine to say. Be ready to explain any file. Good ones to know well: `src/worker/agents`, `src/worker/analysis`, `src/worker/workspace/decisions.ts` and `src/worker/workspace/events.ts`.

## Do not say

- That it saves a certain amount of time or money. It is not measured.
- That it is accurate on real documents. It was tested on synthetic ones.
- That it is compliant or certified. It keeps records that help someone who has to prove something.
- That Dana answered your questions. The answers in [CLIENT_DISCOVERY.md](CLIENT_DISCOVERY.md) are assumptions.
- That it prices risk. It does not.

## Ask them

- Who will own the appetite guide once it is data and not a PDF?
- When an underwriter disagrees with the suggestion, who should hear about it?
- What did the last audit ask for that was hard to find?

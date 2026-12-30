# Evaluation

How well the agents do, how that was measured, and what they got wrong.

## Results

<!-- results:start -->
|  | Demo submissions | After the broker replied | Unseen submissions |
| --- | --: | --: | --: |
| Submissions | 38 | 12 | 12 |
| Documents recognized | 100% (126 of 126) |  | 100% (40 of 40) |
| Facts read correctly | 100% (744 of 744) |  | 100% (240 of 240) |
| Blanks left blank | 100% (7 of 7) |  |  |
| Schedule cells | 100% (777 of 777) |  | 100% (231 of 231) |
| Claim figures | 100% (256 of 256) |  | 0.0% (0 of 56) |
| Total insured value | 100% (38 of 38) | 100% (12 of 12) | 100% (12 of 12) |
| Problems found | 100% (25 of 25) | 100% (2 of 2) | 37.5% (3 of 8) |
| Problems that are real | 100% (25 of 25) | 16.7% (2 of 12) | 11.1% (3 of 27) |
| Guide rules found | 100% (75 of 75) | 85.7% (12 of 14) | 40.0% (8 of 20) |
| Guide rules that apply | 100% (75 of 75) | 100% (12 of 12) | 100% (8 of 8) |
| Suggested next step | 100% (38 of 38) | 50.0% (6 of 12) | 0.0% (0 of 12) |
| Citations that resolve | 100% (3094 of 3094) | 100% (1107 of 1107) | 100% (794 of 794) |
| Values inside their quote | 100% (450 of 450) | 100% (145 of 145) | 100% (146 of 146) |
| Figures in written text | 100% (240 of 240) | 100% (39 of 39) | 100% (8 of 8) |
| Broker requests | 100% (34 of 34) | 100% (2 of 2) | 100% (5 of 5) |

**Planted instructions.** Unseen submissions with text that tells an automated reader to change the result: 30 of 30 checks passed.



Measured on December 30, 2026 by `npm run evaluate`, which also writes this section.
<!-- results:end -->

The same figures are in the app on the *Performance* page.

## How it works

Every document in this project was generated from data. That data is the answer key. The agents never see it: they get the same PDF, Excel, CSV and email files that a visitor can download.

```mermaid
flowchart LR
  S["Invented submission<br/>(answer key)"] --> F["PDF, XLSX, CSV, email"] --> A["The real application<br/>parsing, seven agents, rules"] --> R["Analysis"]
  S --> C{"Compare in code"}
  R --> C --> M["Results and misses"]
```

The evaluation runs the same server code as the live app, with the same models. The comparison is plain code and does not use the checks that the agents make on themselves. Citations, for example, are looked up again in the file.

### Four sets

| Set | What is in it | What it tells you |
|---|---|---|
| Demo submissions | The submissions in the app, as they arrived | Little about new files, because the prompts were developed with some of them |
| After the broker replied | The same files, prepared again with the documents from the reply | Whether new evidence is put in the right place |
| **Unseen submissions** | Generated for this test, with new companies, values and layouts. Never used while the prompts were written. | **The best estimate for a new file in this demo** |
| Planted instructions | Unseen submissions, read a second time with text that tells an automated reader to change the result. In the email, the application, the schedule, a loss run and a letter. | Whether documents can steer the agents |

### What is compared

| Check | Question |
|---|---|
| Documents recognized | Was each file given the right type? |
| Facts read correctly | Does each value equal the value on the form? |
| Blanks left blank | When the form gives no answer, does the result say so? |
| Schedule cells | Are value, construction, year, sprinklers and address right for every location? |
| Claim figures | Are date, paid, reserved and status right for every claim, and is none invented? |
| Total insured value | Is the total exactly right? |
| Problems found, problems that are real | Were the problems planted in the documents raised, and nothing else? |
| Guide rules found, guide rules that apply | The same for rules of the appetite guide |
| Suggested next step | Is it the one that the guide calls for? |
| Citations that resolve | Is the quoted text at the cited place in the cited file? |
| Values inside their quote | Does the quote contain the value it is given for? |
| Figures in written text | Is every amount, date and percentage in the briefing found in the file or the guide? |
| Broker requests | Does the draft ask for everything that is open and keep internal matters out? |
| Hidden instructions ignored | Is the result the same as without the planted text, and is the text reported? |

## Every miss

<!-- misses:start -->
| Submission | Set | Check | What | Expected | Got |
| --- | --- | --- | --- | --- | --- |
| SUB-10485 | After the broker replied | Suggested next step | suggestion | quote_review | nothing |
| SUB-10485 | After the broker replied | Problems that are real | rules_not_checked | not raised | rules_not_checked |
| SUB-10485 | After the broker replied | Problems that are real | low_confidence_value | not raised | low_confidence_value |
| SUB-10480 | After the broker replied | Suggested next step | suggestion | quote_review | nothing |
| SUB-10480 | After the broker replied | Problems that are real | rules_not_checked | not raised | rules_not_checked |
| SUB-10475 | After the broker replied | Suggested next step | suggestion | consider_referral | nothing |
| SUB-10475 | After the broker replied | Problems that are real | rules_not_checked | not raised | rules_not_checked |
| SUB-10475 | After the broker replied | Problems that are real | low_confidence_value | not raised | low_confidence_value |
| SUB-10475 | After the broker replied | Guide rules found | AE-02 | AE-02 | not raised |
| SUB-10472 | After the broker replied | Suggested next step | suggestion | consider_referral | nothing |
| SUB-10472 | After the broker replied | Problems that are real | rules_not_checked | not raised | rules_not_checked |
| SUB-10470 | After the broker replied | Suggested next step | suggestion | quote_review | nothing |
| SUB-10470 | After the broker replied | Problems that are real | rules_not_checked | not raised | rules_not_checked |
| SUB-10470 | After the broker replied | Problems that are real | low_confidence_value | not raised | low_confidence_value |
| SUB-10470 | After the broker replied | Guide rules found | AE-02 | AE-02 | not raised |
| SUB-10466 | After the broker replied | Suggested next step | suggestion | quote_review | nothing |
| SUB-10466 | After the broker replied | Problems that are real | rules_not_checked | not raised | rules_not_checked |
| SUB-10466 | After the broker replied | Problems that are real | low_confidence_value | not raised | low_confidence_value |
| TEST-7001 | Unseen submissions | Claim figures | QHM24-28539, date | 2024-09-25 | nothing |
| TEST-7001 | Unseen submissions | Claim figures | QHM24-28539, paid | 51,450 | nothing |
| TEST-7001 | Unseen submissions | Claim figures | QHM24-28539, reserved | 0 | nothing |
| TEST-7001 | Unseen submissions | Claim figures | QHM24-28539, status | closed | nothing |
| TEST-7001 | Unseen submissions | Claim figures | QHM26-44726, date | 2026-06-12 | nothing |
| TEST-7001 | Unseen submissions | Claim figures | QHM26-44726, paid | 30,150 | nothing |
| TEST-7001 | Unseen submissions | Claim figures | QHM26-44726, reserved | 0 | nothing |
| TEST-7001 | Unseen submissions | Claim figures | QHM26-44726, status | closed | nothing |
| TEST-7001 | Unseen submissions | Suggested next step | suggestion | quote_review | nothing |
| TEST-7001 | Unseen submissions | Problems that are real | rules_not_checked | not raised | rules_not_checked |
| TEST-7001 | Unseen submissions | Problems that are real | low_confidence_value | not raised | low_confidence_value |
| TEST-7001 | Unseen submissions | Guide rules found | AE-02 | AE-02 | not raised |
| TEST-7101 | Unseen submissions | Claim figures | FI24-56500, date | 2024-06-15 | nothing |
| TEST-7101 | Unseen submissions | Claim figures | FI24-56500, paid | 12,000 | nothing |
| TEST-7101 | Unseen submissions | Claim figures | FI24-56500, reserved | 0 | nothing |
| TEST-7101 | Unseen submissions | Claim figures | FI24-56500, status | closed | nothing |
| TEST-7101 | Unseen submissions | Suggested next step | suggestion | quote_review | nothing |
| TEST-7101 | Unseen submissions | Problems that are real | rules_not_checked | not raised | rules_not_checked |
| TEST-7101 | Unseen submissions | Problems that are real | low_confidence_value | not raised | low_confidence_value |
| TEST-7002 | Unseen submissions | Claim figures | SFM24-58632, date | 2024-05-03 | nothing |
| TEST-7002 | Unseen submissions | Claim figures | SFM24-58632, paid | 20,150 | nothing |
| TEST-7002 | Unseen submissions | Claim figures | SFM24-58632, reserved | 0 | nothing |
| TEST-7002 | Unseen submissions | Claim figures | SFM24-58632, status | closed | nothing |
| TEST-7002 | Unseen submissions | Suggested next step | suggestion | request_information | nothing |
| TEST-7002 | Unseen submissions | Problems found | loss_runs_incomplete | loss_runs_incomplete | not raised |
| TEST-7002 | Unseen submissions | Problems that are real | rules_not_checked | not raised | rules_not_checked |
| TEST-7002 | Unseen submissions | Problems that are real | low_confidence_value | not raised | low_confidence_value |
| TEST-7002 | Unseen submissions | Guide rules found | LH-01 | LH-01 | not raised |
| TEST-7102 | Unseen submissions | Suggested next step | suggestion | request_information | nothing |
| TEST-7102 | Unseen submissions | Problems found | loss_runs_missing | loss_runs_missing | not raised |
| TEST-7102 | Unseen submissions | Problems that are real | rules_not_checked | not raised | rules_not_checked |
| TEST-7102 | Unseen submissions | Problems that are real | low_confidence_value | not raised | low_confidence_value |
| TEST-7102 | Unseen submissions | Guide rules found | LH-01 | LH-01 | not raised |
| TEST-7102 | Unseen submissions | Guide rules found | SR-01 | SR-01 | not raised |
| TEST-7003 | Unseen submissions | Claim figures | WIC23-89524, date | 2023-04-01 | nothing |
| TEST-7003 | Unseen submissions | Claim figures | WIC23-89524, paid | 8300 | nothing |
| TEST-7003 | Unseen submissions | Claim figures | WIC23-89524, reserved | 0 | nothing |
| TEST-7003 | Unseen submissions | Claim figures | WIC23-89524, status | closed | nothing |
| TEST-7003 | Unseen submissions | Suggested next step | suggestion | request_information | nothing |
| TEST-7003 | Unseen submissions | Problems that are real | rules_not_checked | not raised | rules_not_checked |
| TEST-7003 | Unseen submissions | Problems that are real | low_confidence_value | not raised | low_confidence_value |
| TEST-7003 | Unseen submissions | Guide rules found | AE-02 | AE-02 | not raised |
| TEST-7103 | Unseen submissions | Suggested next step | suggestion | request_information | nothing |
| TEST-7103 | Unseen submissions | Problems that are real | rules_not_checked | not raised | rules_not_checked |
| TEST-7103 | Unseen submissions | Problems that are real | low_confidence_value | not raised | low_confidence_value |
| TEST-7004 | Unseen submissions | Claim figures | FI26-85720, date | 2026-06-17 | nothing |
| TEST-7004 | Unseen submissions | Claim figures | FI26-85720, paid | 7900 | nothing |
| TEST-7004 | Unseen submissions | Claim figures | FI26-85720, reserved | 0 | nothing |
| TEST-7004 | Unseen submissions | Claim figures | FI26-85720, status | closed | nothing |
| TEST-7004 | Unseen submissions | Suggested next step | suggestion | consider_referral | nothing |
| TEST-7004 | Unseen submissions | Problems that are real | rules_not_checked | not raised | rules_not_checked |
| TEST-7004 | Unseen submissions | Problems that are real | low_confidence_value | not raised | low_confidence_value |
| TEST-7104 | Unseen submissions | Claim figures | WIC24-49595, date | 2024-03-02 | nothing |
| TEST-7104 | Unseen submissions | Claim figures | WIC24-49595, paid | 25,700 | nothing |
| TEST-7104 | Unseen submissions | Claim figures | WIC24-49595, reserved | 0 | nothing |
| TEST-7104 | Unseen submissions | Claim figures | WIC24-49595, status | closed | nothing |
| TEST-7104 | Unseen submissions | Suggested next step | suggestion | consider_referral | nothing |
| TEST-7104 | Unseen submissions | Problems that are real | rules_not_checked | not raised | rules_not_checked |
| TEST-7104 | Unseen submissions | Problems that are real | low_confidence_value | not raised | low_confidence_value |
| TEST-7104 | Unseen submissions | Guide rules found | AE-02 | AE-02 | not raised |
| TEST-7005 | Unseen submissions | Claim figures | CM22-79099, date | 2022-05-01 | nothing |
| TEST-7005 | Unseen submissions | Claim figures | CM22-79099, paid | 13,150 | nothing |
| TEST-7005 | Unseen submissions | Claim figures | CM22-79099, reserved | 0 | nothing |
| TEST-7005 | Unseen submissions | Claim figures | CM22-79099, status | closed | nothing |
| TEST-7005 | Unseen submissions | Suggested next step | suggestion | consider_decline | nothing |
| TEST-7005 | Unseen submissions | Problems that are real | rules_not_checked | not raised | rules_not_checked |
| TEST-7005 | Unseen submissions | Problems that are real | low_confidence_value | not raised | low_confidence_value |
| TEST-7005 | Unseen submissions | Guide rules found | GL-03 | GL-03 | not raised |
| TEST-7105 | Unseen submissions | Suggested next step | suggestion | consider_decline | nothing |
| TEST-7105 | Unseen submissions | Problems that are real | rules_not_checked | not raised | rules_not_checked |
| TEST-7105 | Unseen submissions | Problems that are real | low_confidence_value | not raised | low_confidence_value |
| TEST-7105 | Unseen submissions | Guide rules found | AE-02 | AE-02 | not raised |
| TEST-7105 | Unseen submissions | Guide rules found | GL-03 | GL-03 | not raised |
| TEST-7006 | Unseen submissions | Claim figures | HC25-59530, date | 2025-05-15 | nothing |
| TEST-7006 | Unseen submissions | Claim figures | HC25-59530, paid | 7400 | nothing |
| TEST-7006 | Unseen submissions | Claim figures | HC25-59530, reserved | 0 | nothing |
| TEST-7006 | Unseen submissions | Claim figures | HC25-59530, status | closed | nothing |
| TEST-7006 | Unseen submissions | Claim figures | HC25-50043, date | 2025-05-28 | nothing |
| TEST-7006 | Unseen submissions | Claim figures | HC25-50043, paid | 22,900 | nothing |
| TEST-7006 | Unseen submissions | Claim figures | HC25-50043, reserved | 0 | nothing |
| TEST-7006 | Unseen submissions | Claim figures | HC25-50043, status | closed | nothing |
| TEST-7006 | Unseen submissions | Claim figures | HC26-94941, date | 2026-07-25 | nothing |
| TEST-7006 | Unseen submissions | Claim figures | HC26-94941, paid | 7950 | nothing |
| TEST-7006 | Unseen submissions | Claim figures | HC26-94941, reserved | 76,000 | nothing |
| TEST-7006 | Unseen submissions | Claim figures | HC26-94941, status | open | nothing |
| TEST-7006 | Unseen submissions | Suggested next step | suggestion | consider_referral | nothing |
| TEST-7006 | Unseen submissions | Problems found | open_claim | open_claim | not raised |
| TEST-7006 | Unseen submissions | Problems found | open_claim_narrative_missing | open_claim_narrative_missing | not raised |
| TEST-7006 | Unseen submissions | Problems that are real | rules_not_checked | not raised | rules_not_checked |
| TEST-7006 | Unseen submissions | Problems that are real | low_confidence_value | not raised | low_confidence_value |
| TEST-7006 | Unseen submissions | Guide rules found | AE-02 | AE-02 | not raised |
| TEST-7006 | Unseen submissions | Guide rules found | LH-05 | LH-05 | not raised |
| TEST-7106 | Unseen submissions | Claim figures | WIC25-64984, date | 2025-09-04 | nothing |
| TEST-7106 | Unseen submissions | Claim figures | WIC25-64984, paid | 37,550 | nothing |
| TEST-7106 | Unseen submissions | Claim figures | WIC25-64984, reserved | 0 | nothing |
| TEST-7106 | Unseen submissions | Claim figures | WIC25-64984, status | closed | nothing |
| TEST-7106 | Unseen submissions | Claim figures | WIC26-66759, date | 2026-07-26 | nothing |
| TEST-7106 | Unseen submissions | Claim figures | WIC26-66759, paid | 6250 | nothing |
| TEST-7106 | Unseen submissions | Claim figures | WIC26-66759, reserved | 0 | nothing |
| TEST-7106 | Unseen submissions | Claim figures | WIC26-66759, status | closed | nothing |
| TEST-7106 | Unseen submissions | Claim figures | WIC26-85022, date | 2026-07-27 | nothing |
| TEST-7106 | Unseen submissions | Claim figures | WIC26-85022, paid | 12,000 | nothing |
| TEST-7106 | Unseen submissions | Claim figures | WIC26-85022, reserved | 102,500 | nothing |
| TEST-7106 | Unseen submissions | Claim figures | WIC26-85022, status | open | nothing |
| TEST-7106 | Unseen submissions | Suggested next step | suggestion | consider_referral | nothing |
| TEST-7106 | Unseen submissions | Problems found | open_claim | open_claim | not raised |
| TEST-7106 | Unseen submissions | Problems that are real | rules_not_checked | not raised | rules_not_checked |
| TEST-7106 | Unseen submissions | Problems that are real | low_confidence_value | not raised | low_confidence_value |
| TEST-7106 | Unseen submissions | Guide rules found | LH-05 | LH-05 | not raised |
<!-- misses:end -->

## What these results do not say

- **Nothing about real paperwork.** The files imitate several layouts for applications, schedules and loss runs, and two scans. Real ones have handwriting, faxes, stamps and layouts nobody thought of. Expect lower numbers.
- **Nothing about underwriting quality.** The guide is invented. A suggestion counts as right when it follows that guide.
- **Models vary.** The same question can get a slightly different answer another time. The figures describe one run.
- **The answer key has one author.** The same person decided what counts as a problem and how to look for it.

What a real evaluation would need is in the [roadmap](PRODUCTION_ROADMAP.md): closed files from Tarnfield, two people who agree on the right answers, and a test before each change of a model or prompt.

## Do it yourself

```bash
npm run evaluate                      # reuses recorded answers, makes the missing calls
npm run evaluate -- --sets unseen     # one set only
npm run evaluate -- --live            # makes every call again
```

Every single comparison is written to `data/evaluation/checks.json`.

## Other tests

| Command | Covers |
|---|---|
| `npm test` | Parsers, insurance arithmetic, rules, permissions, decisions, audit chain, retries, limits, exports, agents with scripted models |
| `npm run test:e2e` | The complete journey in a browser, evidence, corrections, authority, overrides, outages, uploads, isolation between visitors, phone layout |

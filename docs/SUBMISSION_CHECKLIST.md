# Submission checklist

Every requirement of the challenge, where it is met, and what is still for Prem to do before sending it in.

## The challenge

| Requirement | Status | Where |
|---|---|---|
| Live public HTTPS URL, no login required, up for at least 14 days | Done | https://tarnfield-underwriting.premdoshi1234.workers.dev |
| Solves the three-day bottleneck at Tarnfield Commercial Insurance | Done | Seven agents prepare a submission on arrival; the assistant and the underwriter start from a verified file |
| Works alongside the existing policy administration system | Done | Simulated PAS with preview, human approval, idempotency, failure and retry (`src/worker/workspace/policy.ts`, `/integrations`) |
| Every quote, decline and referral is made by a human | Done | Enforced by role and authority on the server (`src/worker/workspace/decisions.ts`) and in the UI |
| Preserves evidence, recommendations, decision maker, rationale and audit history | Done | Stored on each decision, linked by a SHA-256 hash chain (`src/worker/workspace/events.ts`), exportable as PDF, JSON and CSV |
| Real AI agents with genuine inference | Done | Seven agents on Cloudflare Workers AI (`src/worker/agents`), verified on live calls and across all 38 demo scenarios |
| Synthetic data and simulated systems clearly labeled | Done | Persistent badge in the top bar, notices on broker messages and PAS sync, and [ASSUMPTIONS.md](ASSUMPTIONS.md) |
| Client-facing presentation video, under 10 minutes and under 500 MB | Done (AI voice) / Ready to record (personal voice) | `artifacts/Tarnfield_Demo.mp4` (5:35, 21.1 MB, 1920×1080 H.264/AAC), `artifacts/Personal_Presentation_Script.md`, `artifacts/Recording_Guide.md` |
| Source code and README with assumptions | Done | `README.md`, `docs/`, and `artifacts/Tarnfield_Source_Code.zip` |

## What was verified

- `npm run typecheck`: passes across client, worker, scripts and tests (`0 errors`).
- `npm run lint`: passes with `0 errors` and `0 warnings`.
- `npm test`: `1,826` unit tests across `19` files pass (`0 failed`, `0 skipped`), covering document parsing, deterministic checks, all seven AI agents and the orchestrator, contextual Q&A, authority, state transitions, idempotency, hash chain, PDF reports and synthetic scenarios.
- `npm run build`: clean production build of client and worker bundles; verified from a clean `npm ci` in an isolated directory with `0` `npm audit` vulnerabilities.
- `npm run test:e2e`: `48` Playwright tests across `10` spec files pass on both local preview and the live deployed Cloudflare Worker (`desktop` 1440×900 and `phone` 390×844), plus axe accessibility checks (`0 violations` across 19 pages at 1440px, 1280px, 768px and 390px).
- `npm run evaluate`: `100.0%` across all 15 accuracy and grounding measures (`0 misses`) on all 38 authored demo submissions, `100.0%` on malformed, incomplete, outage and contradiction sets, and `30 of 30` planted prompt-injection checks ignored (`docs/EVALUATION.md`).

## Before you submit

1. **Record your own voice, if you can.** The challenge says *"You are presenting to the client."* `artifacts/Tarnfield_Demo.mp4` is complete and uses a clearly labeled AI voice. Recording yourself with `artifacts/Personal_Presentation_Script.md` and `artifacts/Recording_Guide.md` is the stronger choice.
2. **Read [INTERVIEW_PREPARATION.md](INTERVIEW_PREPARATION.md).** Practice the one-minute summary, the walkthrough of `SUB-10479`, the numbers from `EVALUATION.md` and the 26 questions.
3. **Create the GitHub repository when you are ready** and push this folder, or upload `artifacts/Tarnfield_Source_Code.zip`. No secrets are in the tree; `.dev.vars`, `.wrangler` and local caches are ignored by `.gitignore`.
4. **Open the live URL once in a private window** to see what a reviewer sees.

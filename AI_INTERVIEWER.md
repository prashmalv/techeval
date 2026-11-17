# AI Interviewer

Multi-tenant AI-led interviewing built into RLAI TechEval — end to end: an org creates a job, adds applicants, schedules a round, the candidate takes a live voice interview with an AI interviewer under proctoring, and the hiring team gets a scored report.

- **Phase 1** — organisations, jobs, rounds, applicants, interviewer personas, scheduling with expiring links, team management, credit billing.
- **Phase 2** — the live interview room: streaming speech-to-text, a Claude-driven interviewer, neural TTS, proctoring, and session recording.
- **Phase 3** — automated evaluation: skill-wise scores, Q/A analysis, hire recommendation, proctoring verdict.

## Getting it running

```bash
npm install --legacy-peer-deps   # eslint 9 vs eslint-config-next 14 conflict is pre-existing
npx prisma generate
npx prisma db push               # or: npx prisma migrate dev --name ai_interviewer
npm run db:seed                  # admin user + RLAI org + 3 starter interviewers + 20 credits
npm run dev
```

Then sign in and open **`/hire`**.

### New environment variables

| Variable | Needed for |
|---|---|
| `AZURE_STORAGE_CONTAINER_INTERVIEWS` | Recordings and proctoring screenshots |
| `AZURE_SPEECH_KEY` / `AZURE_SPEECH_REGION` | Speech-to-text and Neural TTS in the interview room |

`ANTHROPIC_API_KEY`, `AZURE_STORAGE_CONNECTION_STRING`, and the SMTP block are already required and are reused as-is.

**Without Azure Speech configured the interview still runs** — the room detects the missing config and falls back to a typed-answer chat. Useful for testing the interviewer and evaluation before Speech is provisioned.

## Routes

| Route | Purpose |
|---|---|
| `/onboarding` | Create an organisation (also used to create additional orgs) |
| `/hire/jobs` | Job openings list with pipeline stats |
| `/hire/jobs/[id]` | Job detail — Job details / Rounds / Applicants / Interviews tabs |
| `/hire/ai-interviewers` | Interviewer personas: style, voice, greeting, persona prompt |
| `/hire/interviews` | Org-wide interview list with invite logs |
| `/hire/interviews/[id]` | Evaluation report (renders once Phase 3 populates it) |
| `/hire/team` | Members, roles, pending invitations |
| `/hire/subscription` | Credit balance, packs, GST order summary, credit and purchase logs |
| `/hire/settings` | Organisation name, billing email, GSTIN |
| `/invite/[token]` | Team invitation acceptance |
| `/live/[token]` | Candidate interview room — no login, the link is the credential |

## Domain model

`Organization` is the tenant boundary. Every query in `/api/hire/*` scopes through `requireOrg()` in [lib/org.ts](lib/org.ts), which resolves the active org from a cookie but only ever selects among orgs the caller is actually a member of.

```
Organization ──┬── Membership (OWNER > ADMIN > RECRUITER > VIEWER)
               ├── OrgInvite            (email-bound, expiring token)
               ├── AIInterviewer        (persona, voice, style)
               ├── Applicant ───────────┐
               ├── Job ─── InterviewRound (must-have / good-to-have skills, duration)
               │      └── JobApplicant ─┘ (resume relevancy %)
               ├── Interview ──┬── InterviewMessage    (transcript)
               │               ├── ProctoringEvent     (screenshots, face/voice/tab flags)
               │               ├── InterviewEvaluation (skill scores, recommendation)
               │               └── InviteLog           (delivery per send attempt)
               └── CreditLedger / CreditPurchase
```

The pre-existing `Application` / `Answer` / `Evaluation` models for the written assessment are untouched — the two products coexist.

## Design decisions worth knowing

**Interview access.** Each interview gets its own 32-byte `accessToken` and an `expiresAt`. Resending an expired invite mints a *new* token and invalidates the old one, so a forwarded stale link cannot be revived.

**Credits.** 1 credit = 15 minutes. Scheduling checks the balance for the whole batch up front and refuses with HTTP 402 rather than half-scheduling. The actual debit happens when the session runs (Phase 2) — `recordCredits()` writes the balance and the ledger row in one transaction, so `balanceAfter` can never disagree with `Organization.creditBalance`.

**Deletion.** Anything with interview history is archived or deactivated rather than deleted — jobs with interviews close, rounds with interviews archive, interviewers in use deactivate. Reports and recordings keep their attribution.

**Privilege escalation.** A member cannot invite or promote anyone above their own role, and the last active Owner cannot be demoted, suspended, or removed.

**Rich text.** Job descriptions are stored HTML rendered to other users, so they run through `sanitizeRichText()` ([lib/sanitize.ts](lib/sanitize.ts)) on write *and* on render — a tag allowlist with all attributes stripped.

**AI calls.** All on `claude-opus-5` via [lib/ai/client.ts](lib/ai/client.ts), using structured outputs (`output_config.format`) so responses are schema-valid without a parse-and-retry loop. Resume PDFs go to Claude as native document blocks — no PDF-parsing dependency. Extraction calls run at `low` effort to keep cost down.

**Bulk operations.** Adding applicants reports per-row outcomes (`added` / `skipped` with reasons) so one bad row in a paste of 50 does not discard the rest.

## The live interview

### Flow

```
/live/<token>  ──▶ pre-flight: camera + mic check, level meter, consent
                     │
                     ▼
POST /start        ──▶ status IN_PROGRESS, opening line written to transcript
                     │
                     ▼
      ┌──── interviewer speaks (Azure TTS, recognition muted) ────┐
      │                                                            │
      │    candidate speaks → streaming STT → 2.5s silence         │
      │                          │                                 │
      │                          ▼                                 │
      │    POST /turn ──▶ Claude picks the next question ──────────┘
      │                          │
      │                          └─ isComplete → wrap up
      ▼
POST /end          ──▶ debit credits, run evaluation, write report
POST /recording    ──▶ store the session video
```

Running alongside, every ~25s: `POST /proctor` with a webcam frame → vision analysis → `ProctoringEvent` rows. Tab switches, focus loss, and clipboard activity are reported as they happen.

### How the interviewer decides what to ask

[lib/ai/interviewer.ts](lib/ai/interviewer.ts) replays the whole transcript on each turn and returns a structured decision — `reply`, `skillKey`, `isComplete`, `coveredSkills`. The system prompt carries the persona, the round's must-have skills, the recruiter's questioning plan, and the candidate's parsed resume, plus explicit instruction on pacing against the clock, escalating from basic to scenario questions, following up on vague answers, and never revealing the criteria or how the candidate is doing.

**It interviews them about their own work.** Resume parsing extracts the projects a candidate describes (name, what they built, tech used), and the interviewer is required to open its first substantive question by naming one of them, then escalate *inside* that project — what was theirs versus the team's, why that approach, what broke. Must-have skills are assessed through the project wherever the two overlap, because evidence from real work is worth more than a textbook answer and is much harder to fake. When a resume lists no projects, it falls back to the skills the candidate claims that the round's rubric does not cover ([lib/live/context.ts](lib/live/context.ts) computes that set).

This needed the escalation rule rewritten rather than a new instruction bolted on: an added "also ask about projects" line lost every time to "start with a short factual question", and the round stayed generic. Escalation now runs *through* their work instead of competing with it.

Time remaining is passed on every turn so it can pace itself. Past the round length plus a 60s grace, the server forces a closing line rather than letting a forgotten tab run up credits.

### Proctoring

The webcam frame check ([lib/ai/proctor.ts](lib/ai/proctor.ts)) reports only what is visible — face count, whether the face is clear, phones or notes in shot — and never guesses at intent. The judgement about whether the session was honest happens once, at evaluation time, with the transcript alongside the events. That is deliberate: repeated framing warnings are a session-quality problem, not evidence of cheating, and conflating the two produces false accusations.

Proctoring never blocks the candidate. Every failure path in `/api/live/[token]/proctor` returns 200 — a monitoring hiccup must not cost someone their interview.

### Cost lever

`PROCTOR_MODEL` in [lib/ai/proctor.ts](lib/ai/proctor.ts) is the biggest cost driver: one vision call every 25 seconds for the whole interview. It defaults to `claude-opus-5` like everything else; the task is simple classification, so switching it to `claude-haiku-4-5` cuts frame-check cost substantially with little quality loss. Left at the default deliberately — that call is yours to make.

## Operational notes

**Speech credentials never reach the browser.** `/api/live/[token]/speech-token` exchanges the subscription key for a 10-minute Azure token, gated on a valid interview link so a random visitor cannot spend your Speech quota.

**Billing is capped at the round length.** An interview that overruns because a tab stalled bills the planned duration, not the wall clock.

**`/end` is idempotent.** A double-submit from an unloading page will not double-charge or re-run the evaluation. If evaluation fails, the candidate still gets a clean exit and the report can be regenerated by calling `finaliseInterview()` again.

**Silent sessions get a factual stub, not a score.** When no candidate speech was captured, the report says so and flags a possible microphone problem rather than asking the model to score silence.

# TechEval — Concept Note

**RLAI TechEval — AI Interviewer**
Internal reference for the sales & marketing team.
Status: live in production.

> TechEval runs the first technical round so the client's engineers don't have to.
> An AI interviewer that speaks to candidates, probes their claimed skills, watches for
> impersonation, and hands the hiring team a scored report the next minute.

---

## 1. What it is

TechEval is a hiring tool that conducts the **first-round technical interview end to end**.

The client sets up a job and tells us which skills matter. Every shortlisted candidate gets a private link, joins on camera at a time that suits them, and has a real spoken conversation with an AI interviewer for 15–20 minutes. The interviewer asks its own questions, escalates from basics to job-realistic scenarios, and follows up when an answer is vague.

The whole session is recorded and proctored. When it ends, the hiring team gets a report: a score out of 10 against each skill they named, the transcript, question-by-question analysis, and a hire recommendation — plus what the camera actually observed.

**The core value:** the client's senior engineers stop spending their week on candidates who were never going to clear the first filter.

---

## 2. The problem it removes

First-round screening is the most repetitive and most expensive part of technical hiring. It is done by the people the company can least afford to occupy — senior engineers and tech leads — and it scales badly. Every extra candidate is another calendar invite, another rescheduling email, another hour gone.

**Ask the prospect for four numbers and the case builds itself. Use theirs, not industry averages.**

| Question | Why it matters |
|---|---|
| How many first-round screens a month? | This is the volume TechEval absorbs. Below ~20/month, sell consistency and speed rather than cost. |
| Who runs them, and what does that hour cost? | Loaded cost of a senior engineer's hour × screens per month = the line item you are displacing. |
| How long from application to first interview? | Past a week means they are losing candidates to faster competitors. TechEval removes the scheduling wait entirely. |
| What share clear the first round? | A low pass rate is the strongest signal you will find — most of that senior-engineer time produced a rejection. |

---

## 3. How it works — five steps, only two need a human

| # | Step | Who |
|---|---|---|
| 1 | **Set up the job.** Title, seniority, experience band, required skills. The job description can be generated and then edited. | Recruiter, once per role |
| 2 | **Define the round.** Length, and which skills are must-have vs good-to-have. These become the scored criteria on every report, so the client controls exactly what gets assessed. TechEval can draft the split and the questioning plan for review. | Recruiter, once per role |
| 3 | **Add candidates.** One at a time or pasted in bulk. Upload a resume and it is read automatically — contact details, skills, experience — then scored 0–100 against that specific job, with matched and missing skills listed. Weak fits can be dropped before a credit is spent. | Recruiter |
| 4 | **Candidate takes the interview.** They open their link, allow camera and microphone, and talk. No account, no install, no waiting for a mutually free slot. The interviewer paces itself and closes on time. | Candidate, unattended |
| 5 | **Team reads the report.** Skill-wise scores, transcript, question verdicts, proctoring findings, hire recommendation. The hiring decision stays entirely with the client. | Hiring team |

---

## 4. The differentiator — it interviews, it doesn't read out a form

This is the part to demo, because it is what separates TechEval from a questionnaire with a webcam. The interviewer is given the client's skill list and a time budget, then makes its own decisions turn by turn.

- **It escalates.** A short factual question first, then something needing reasoning, then a scenario from the actual job. It stops pushing once a skill can be scored.
- **It follows up on waffle.** "We used best practices" gets one specific follow-up — which library, what data volume, what broke. Vague answers don't slip through.
- **It knows when to move on.** If a candidate clearly can't answer at the basic level, it goes to the next skill instead of grinding them down.
- **It sounds like a person.** One question at a time, a short acknowledgement, natural pacing. Indian-English and Hindi voices available. Candidates who mix Hindi and English are handled without penalty.
- **It gives nothing away.** Never reveals the scoring criteria, never says whether an answer was right, never coaches. Every candidate faces the same rubric.
- **It has a persona.** Clients build named interviewers — screening, technical, managerial or HR — each with its own voice and style, assigned per round.

---

## 5. Proctoring — the trust problem, addressed with evidence

Impersonation and outside help are the reasons clients distrust remote screening. TechEval watches the session and records what it sees, without turning that into an accusation.

**What is monitored**

- Nobody in frame, or more than one person in frame
- Face turned away, cropped, or too dark to identify
- A phone or second screen apparently being read from
- Printed notes visible in shot
- Switching tabs or losing window focus
- Clipboard copy and paste activity
- Periodic camera snapshots kept as evidence
- Full session video recording

**The distinction worth selling:** repeated bad camera framing is a session-quality issue, not dishonesty. TechEval keeps them separate. The report states plainly what was observed and what it does and does not imply, and the cheating verdict is reached once, with the transcript in view.

That is what makes a rejection **defensible** rather than arguable.

---

## 6. What the client actually receives

Show this in the first meeting — it is the whole product in one screen.

**Sample report — Python Developer (Data Engineering), Screening Round**
Recommendation: **No Hire**

*Must-have skills*

| Skill | Score | Note |
|---|---|---|
| Python fundamentals | 2 / 10 | Called list, tuple and set "collections for storing data" but could not explain when to use each. |
| Pandas proficiency | 0 / 10 | Interview ended before this skill could be assessed. |
| Data pipeline design | 0 / 10 | Interview ended before this skill could be assessed. |

Note the honesty: a skill the interview never reached scores **zero and says so**, rather than being quietly guessed at.

**Also included**

- Overall score out of 100, and a communication score
- Good-to-have skills scored separately
- Every question with the answer given and a verdict (Strong / Adequate / Weak / Not answered)
- Strengths and areas for growth
- Written summary and what the next interviewer should probe
- Proctoring findings with camera evidence
- Full timestamped transcript
- Session video recording

---

## 7. Who to target

The qualifier is **volume of repetitive technical screening**, not company size. Sort prospects by that.

| Segment | Why it lands |
|---|---|
| **IT services & product engineering** | Continuous hiring across many similar roles; tech leads pulled into screening constantly. Strongest fit. |
| **Staffing agencies, RPO, consultancies** | They screen for other people's roles and are judged on shortlist quality. TechEval lets them deliver a scored, evidenced shortlist instead of a resume pile — a service they can charge for. |
| **Campus & fresher drives** | Hundreds of candidates in a compressed window. Parallel unattended interviews are the only way without a small army. |
| **GCCs, BPO, KPO** | Large funnels with a defined skill bar. Consistency across thousands of candidates is the pain. |
| **Fast-scaling startups** | Hiring hard with no recruiting function; founders and leads personally doing every first round. |
| **Distributed hiring** | Candidates across cities and time zones. Scheduling is the bottleneck; unattended interviews remove it. |

### Signals worth chasing

Any one of these in a conversation or a job post is worth a demo.

- Senior engineers openly complaining about interview load
- The same role posted repeatedly for months
- Long gaps between application and first interview
- High no-show rates on first-round calls
- Complaints that interview quality varies by interviewer
- An ATS in place but nothing automating screening
- Worry about candidate impersonation in remote hiring
- A hiring surge announced or funded

---

## 8. Discovery questions

1. How many first-round technical interviews do you run in a month?
2. Who runs them today — recruiters, or engineers?
3. How long does a candidate wait for that first conversation?
4. Of everyone who takes it, what share moves forward?
5. How do you keep the bar consistent across interviewers?
6. If a candidate disputes a rejection, what evidence do you have?
7. Have you had a case where the person hired wasn't the person interviewed?
8. What happens to your process when hiring doubles next quarter?

---

## 9. Objection handling

| They say | You say |
|---|---|
| "Candidates won't want to talk to an AI." | Most prefer it to waiting two weeks for a slot. They interview when it suits them, get a fair and identical rubric, and reach a human faster. This is the first filter, not the final interview. |
| "AI can't judge a candidate properly." | It doesn't decide anything. It assesses the skills your client named, shows the evidence for each score, and hands over a recommendation. The hiring call stays with the client — with more evidence than a phone screen leaves behind. |
| "How do we know they aren't cheating?" | Camera monitoring, tab and focus tracking, snapshots and a full recording. The report separates framing problems from actual dishonesty and states what was observed. |
| "We already have an ATS." | An ATS tracks candidates; it doesn't interview them. TechEval fills the gap between shortlisting and the human interview. It sits alongside, it doesn't replace. |
| "What about bias and compliance?" | Every candidate gets the same rubric and the same interviewer — more consistent than a rotating panel. Transcript and recording are retained, so any decision can be reviewed. |
| "Our roles are too specialised." | The rubric is defined per round by the client. If they can name the skills and say what a good answer looks like, TechEval will interview against it. |
| "What does it cost?" | Roughly the price of a coffee per interview. Put that next to an hour of their senior engineer's time. |

---

## 10. Commercials — priced per interview, not per seat

Credits are consumed only when an interview actually runs. **One credit = 15 minutes**, so a standard screening round costs one credit. No per-recruiter licence, no annual minimum.

| Pack | Credits | Price (pre-GST) | Per 15-min interview |
|---|---|---|---|
| Basic | 25 | ₹2,475 | ₹99 |
| Growth | 100 | ₹9,500 | ₹95 |
| Scale | 500 | ₹44,000 | ₹88 |

- All prices **pre-GST**; 18% GST applies as CGST 9% + SGST 9%.
- **Volume discounts stack:** 10% off for 2–9 packs, 20% off for 10 or more — taking the largest pack under **₹71 per interview**.
- Clients see their balance, a full usage ledger and invoices inside the product.

**Anchor every price conversation to one hour of the interviewer they are replacing. That is the entire argument.**

---

## 11. Guardrails — don't oversell these

A promise we can't keep costs more than a deal we don't win. If a prospect needs any of the following, say it is on the roadmap rather than implying it ships today.

- **Live coding.** The interview is spoken. There is no in-browser code editor, so this does not replace a hands-on coding round.
- **Final-round interviews.** It is built to be the first filter. Position it that way.
- **ATS integrations.** No prebuilt connectors to Workday, Greenhouse, Lever or similar today.
- **Full Hindi interviewing.** Hindi voices exist and candidates can mix Hindi and English freely, but a fully Hindi-language interview is not tuned yet.
- **Automated invite email.** Email delivery needs configuring per client. Until it is set up, interview links are copied from the product and sent by the recruiter — fine for a pilot, worth flagging for high volume.

---

## 12. Next step — ask for one role, not a rollout

The demo that closes is the prospect's own. Take a live vacancy of theirs, set up the job and round in front of them, and have someone on their team sit the interview and read their own report. It takes under half an hour and answers every objection above at once.

Then propose a pilot on a **single role: one job, one round, twenty candidates**. Small enough to approve without procurement, large enough that the time saved is obvious in their own numbers.

---

*Internal sales and marketing reference. Product details and pricing are current as of this document; confirm before quoting in writing.*

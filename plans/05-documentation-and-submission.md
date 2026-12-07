# Slice 5 · Documentation and submission review

**Budget:** 25 minutes. **Depends on:** Slices 1–4. Capture decisions, transcript references, and elapsed time throughout the work.

## README checklist

1. Document commands to set up PostgreSQL, apply the schema, start the app, and run tests, including the concurrency demonstration.
2. Explain the actual implementation sequence.
3. Describe the tables, indexes, constraints, and why they were chosen.
4. Explain how a per-event row lock prevents overbooking and how the real-database test checks it.
5. Explain logical expiration, the decision-time clock rule, and alternatives considered.
6. Describe what you personally learned and how you learned it.
7. Summarize AI use and decisions you actually accepted, changed, or rejected.
8. Record API assumptions, limitations, unfinished work, and unverified behavior.
9. Add a short paragraph on what you would investigate at 100× traffic.
10. Include actual elapsed work intervals in the rough time log.

## Collaboration and packaging

- Keep `AI-DECISIONS.md` brief. For each meaningful suggestion, record your decision, rationale, and how you checked it.
- Include complete, unedited AI conversations in `ai-transcripts/` or use the assignment's alternative of share links in the README.
- Run the documented commands against a fresh test database. Record the observed concurrency counts and SQL invariant check.
- For a ZIP submission, exclude dependency and build directories. For a public GitHub submission, verify the repository contents before replying and stop pushing after sending the link. Reply by the deadline in the assignment email.

## Acceptance

The submission contains source, tests, a runnable concurrency demonstration, the README, and transcript coverage. The plan allocates 130 minutes for Slices 1–5. Use actual discovery time to check the remaining allowance against the three-hour cap. Cut optional setup and extra performance work first.

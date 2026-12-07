# Agent guide

## Assignment and workflow

This is the Prismforce SDE-2 event booking take-home. Read [the assignment PDF](Event%20Booking%20Assignment.pdf) and the relevant [implementation slice](plans/) before changing code. The recruiter set a three-hour cap including discovery, verification, and packaging. Work on the slice the user authorizes and capture assumptions or API changes for the README.

One Codex agent implemented the slices with the candidate's authorization. No separate implementation or verification agents are configured. The candidate owns design approval and submission. Use the assigned slice's acceptance checks when reviewing changes.

## Skills

Use these catalog skill names when available. The repository works without the skills installed.

| Skill | When to use |
| --- | --- |
| `pdf:pdf` | Read or recheck the original assignment. Used during discovery. |
| `ecc:typescript-patterns` | Write and review TypeScript. Used for Slice 1. Keep strict mode and validate request inputs at runtime. |
| `ecc:postgres-patterns` | Used to review the repository's PostgreSQL queries and indexing approach. |
| `ecc:api-design` | Consult when reviewing API contract decisions beyond the supplied routes. |

Use npm for dependency management, the TypeScript compiler for the build, Node's test runner with HTTP requests for integration tests, and real PostgreSQL for storage behavior. Keep dependencies focused. The service uses Express, `pg`, Zod, and explicit SQL.

## Current scope and design

- The service implements events, hold admission, confirmation, early release, and confirmed booking history. See the README for the API and exact lifecycle responses.
- General-admission events have a fixed positive integer capacity. The brief treats `user_id` as a plain string and limits holds to one through four seats for five minutes.
- Preserve `confirmed quantity + active held quantity <= total_seats` through the shared per-event transaction protocol. At `READ COMMITTED`, use one checked-out client, lock the event row first in a separate statement, then read current reservation state and sample database time for the decision. Roll back on failure and report success after commit.
- A held reservation is active only while `expires_at > decision_time`. Confirmation keeps its seats occupied and returns the existing booking on retry. Released or expired holds consume no capacity. Follow the plan files for lifecycle responses and boundary cases.
- Preserve the suggested API unless the candidate approves a documented change. Deployment, authentication, payments, UI, seat maps, emails, and notifications are out of scope. The planned implementation also omits Redis, background expiration workers, and hold-creation idempotency keys.

## Run and verify

Use Node.js 22 or later and a running PostgreSQL server. Set `DATABASE_URL` for a fresh service database and `TEST_DATABASE_URL` for a separate test database. Keep credentials outside the repository and transcripts.

```sh
npm ci
npm run db:init
npm run build
npm start
```

Run `npm test` with `TEST_DATABASE_URL` set. Tests create and remove their own randomly named schema. The test database role must be able to create schemas.

Run the focused concurrency check with `npm run test:concurrency` against real PostgreSQL. The required burst is 50 simultaneous one-seat requests on a 10-seat event with 10 successes and 40 conflicts. Independently check persisted quantities and successful hold IDs in SQL. Use short or past deadlines to verify expiry.

## Evidence and handoff

Keep complete AI transcripts in `ai-transcripts/` or include share links in the README. Record the candidate's actual accepted, changed, or rejected AI suggestions in `AI-DECISIONS.md`. Record actual elapsed time, verification results, and known limitations. Use the final slice checklist for all README and submission requirements.

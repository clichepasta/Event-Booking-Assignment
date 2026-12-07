# Slice 2 · Holds and the concurrency proof

**Budget:** 35 minutes. **Depends on:** Slice 1.

Implement hold admission and live seat availability against PostgreSQL.

## Work

- Implement `POST /events/{id}/holds`. Require a nonblank opaque `user_id` and an integer `quantity` from 1 to 4. Return `201` with `hold_id`, `event_id`, `quantity`, and `expires_at`. Return `409` for insufficient capacity.
- At `READ COMMITTED`, use one checked-out client for the whole transaction. Lock the event row in its own statement, then use a fresh statement to evaluate availability. Sample database time once after the lock for the decision and the five-minute deadline. Commit before responding.
- Count confirmed reservations and held reservations with `expires_at > cutoff`. Use the same inclusion rule for the event read, with a single statement-time cutoff. Roll back on failure and release the checked-out client.
- Likely files include `src/reservations.ts`, the event and hold routes, `tests/holds.test.ts`, and `tests/concurrency.test.ts`.

## Acceptance and tests

- Check that a multi-seat hold lowers availability, an insufficient-capacity request writes no row, and an expired fixture frees seats. Test invalid quantities and missing events.
- Against real PostgreSQL, dispatch 50 simultaneous one-seat requests for a 10-seat event. Expect exactly 10 responses with `201` and 40 with `409`.
- From an independent SQL connection, verify that the event has exactly 10 reservation rows totaling 10 active seats, zero confirmed seats, and zero free seats. Match successful response IDs to the persisted rows.

## Review

Trace two competing hold requests through the lock. Verify that the request that waited reads the prior committed write before admitting its own hold.

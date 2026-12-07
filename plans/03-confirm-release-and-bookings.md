# Slice 3 · Confirmation, release, and booking history

**Budget:** 25 minutes. **Depends on:** Slice 2.

Complete the lifecycle using the same event lock as hold admission.

## Work

- For confirmation and release, look up the hold's immutable event ID, lock that event first, then re-read reservation state and evaluate it with database time.
- Implement `POST /holds/{id}/confirm`. Confirm an active hold with `200` and return the same booking on retries, using the hold ID as the booking ID. Return `410` for a logically expired hold and `409` for a released hold.
- Implement `DELETE /holds/{id}`. Return `204` for an active, already released, or expired hold. Return `409` for a confirmed hold. Both routes return `404` for a well-formed unknown hold ID.
- Implement `GET /users/{user_id}/bookings`. Return confirmed bookings for that user, or an empty array.
- Extend the reservation module and HTTP routes. Add `tests/lifecycle.test.ts`.

## Acceptance and tests

- Confirming preserves consumed capacity, even after the original deadline passes. Booking lookup shows the booking only for its owner.
- Early release restores capacity immediately. Repeated release leaves it unchanged.
- Duplicate confirmations return the same booking ID. When confirmation and release compete for an active hold, exactly one transition succeeds. Verify the terminal state and consumed quantity through SQL.

## Review

Check every terminal-state response. Confirm and release must both re-read state after acquiring the event lock.

# Slice 4 · Integration verification

**Budget:** 25 minutes. **Depends on:** Slice 3.

Verify lifecycle behavior across clock boundaries, competing transactions, and application restarts.

## Work and acceptance tests

- Use a dedicated PostgreSQL test database and fresh events for test isolation. Keep enough pool connections to exercise overlapping requests.
- Verify that `expires_at <= cutoff` frees an unconfirmed hold, including equality with a fixed test cutoff. Use past deadlines and short-lived database fixtures.
- Hold the event lock from an independent connection, start confirmation before expiration, verify it is waiting on that lock, and release the lock after the database clock reaches the deadline. Expect `410`.
- Run concurrent duplicate confirmations. Confirm that the database holds one confirmed reservation and both responses identify the same booking.
- Create an active hold and a confirmed booking, restart the app against the same database, and verify availability, booking history, and the ability to resolve the existing active hold.
- Re-run the 50-request test on a fresh event. Query PostgreSQL directly for the sum of confirmed and active held quantities and compare it with stored capacity.
- If time permits, repeat the burst across two app processes sharing the database.

Likely files are the integration tests and their database fixtures in `tests/`.

## Review

Inspect rollback and connection release on failure. Record actual results and identify checks that remain unverified.

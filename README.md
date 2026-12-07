# Event Booking Service

General-admission inventory with five-minute holds, confirmation, early release, and booking history.

## 1. Run the service and tests

Use Node.js 22+ and PostgreSQL. Create two empty databases, one for the service and one for tests. The database role needs permission to create tables in the service database and schemas in the test database.

```sh
npm ci
export DATABASE_URL='postgresql://localhost/event_booking'
npm run db:init
npm run build
npm start
```

Set the URL for your local database and credentials. The server listens on port 3000 by default. Apply the schema once per fresh service database.

```sh
export TEST_DATABASE_URL='postgresql://localhost/event_booking_test'
npm test
npm run test:concurrency
```

The tests create and remove isolated schemas. The concurrency command sends 50 simultaneous one-seat requests to two service processes sharing PostgreSQL. It requires 10 successes and 40 conflicts and independently checks the stored hold IDs and quantities.

| Request | Input and successful result |
| --- | --- |
| `POST /events` | JSON `name`, `starts_at`, `total_seats`. Returns `201` and the event, including `id`. |
| `GET /events/{id}` | Returns the event and `available_seats` at read time. |
| `POST /events/{id}/holds` | JSON `user_id` and integer `quantity` from 1 to 4. Returns `201` with `hold_id`, `event_id`, `quantity`, and `expires_at`. Insufficient seats return `409`. |
| `POST /holds/{id}/confirm` | Returns `200` and the booking. Repeats return the same booking. An expired hold returns `410` and a released hold returns `409`. |
| `DELETE /holds/{id}` | Returns `204` for active, released, or expired holds and `409` for confirmed holds. |
| `GET /users/{user_id}/bookings` | Returns a JSON array of confirmed bookings, ordered by ID. Percent-encode the user ID as a path segment. |

Malformed input returns `400` and unknown event or hold IDs return `404`. Booking records contain `booking_id`, `event_id`, `user_id`, `quantity`, and `confirmed_at`. The booking ID is the original hold ID.

## 2. Development approach

Read the brief and compared concurrency and expiry strategies before coding. Built persistence and event routes first, then implemented hold admission and availability, followed by confirmation, release, and booking history. Verified behavior with PostgreSQL, including contention across processes, rollback, expiry at the boundary, and restart persistence.

## 3. Data model

- `events` stores a generated ID, name, start time, and positive capacity.
- `reservations` stores event and user IDs, quantity, status, expiry, and optional confirmation time. One reservation row becomes the booking. Constraints enforce the event foreign key, the quantity range, and the relationship between status and confirmation time.
- The event index supports capacity calculations. A partial user index covers confirmed reservations for booking history. Timestamps use `timestamptz` and the API returns UTC.

## 4. Preventing overbooking

All reservation mutations lock the same event row. The lock, decision, and write use one connection and one transaction. At `READ COMMITTED`, a separate statement after lock acquisition sees the preceding writer's committed changes. Admission adds seats only when capacity permits. Confirmation preserves occupied quantity, and release or expiry reduces it. Different events can proceed independently. PostgreSQL coordinates the lock across app processes and rolls back incomplete transactions when connections end.

Verified with PostgreSQL 17.12. The two-process burst produced 10 successful holds and 40 conflicts. An independent SQL query verified exactly 10 active hold rows totaling 10 seats and matched the row IDs to successful responses. Further tests cover concurrent confirmation and release, rollback after a failed write, expiration during a lock wait, and restart persistence.

## 5. Hold expiration

A held reservation consumes seats while `expires_at > cutoff`. At equality the seats are free. Mutations sample PostgreSQL's clock after acquiring the event lock. The event read uses a single statement-time cutoff. Confirmation is judged at the locked decision and can commit immediately afterward. The original deadline has no effect on a confirmed booking. In-memory timers disappear on restart, and scheduled cleanup can lag. Timestamp comparisons make seats available without either mechanism.

## 6. Learning

The integration suite checks the effect of reading capacity after a lock wait and the difference between database decision time and transaction-start time. The first integration run also exposed that PostgreSQL `SUM(integer)` returns `bigint`. An explicit integer parameter type lets the hold query use the same quantity for both comparison and insertion. Candidate reflection on what was personally new is pending review.

## 7. Working with AI

See [AI-DECISIONS.md](AI-DECISIONS.md) for approval and verification evidence. The [Codex conversation export](ai-transcripts/codex-conversation.md) captures the assignment thread through the implementation and verification update. Refresh the export after the final handoff and add any other assignment AI conversations before submission.

## 8. Assumptions and limitations

- Start time is event metadata. User IDs are opaque, case-sensitive strings. The service accepts positive integer IDs and capacities within PostgreSQL's integer range and offset-qualified ISO 8601 event timestamps.
- Current availability is a committed snapshot. Seat allocation is decided again within the write transaction.
- The capacity guarantee assumes every reservation writer uses the locking protocol and the database clock does not move backward across an expiry boundary. Expired and released reservations are retained. An uncertain hold-creation retry can allocate a second hold if seats remain.
- Deployment, accounts and authentication, payments, UI, seat maps, notifications, and background cleanup are outside this implementation.

## 9. At 100× traffic

Measure lock wait, transaction duration, and the availability query plan under hot-event bursts. If retained reservation history drives query cost, consider narrower indexes and archival. If the event-row lock dominates latency, reduce work inside the transaction first, then evaluate a different inventory model with a fresh correctness argument for expiry and recovery.

## 10. Time log

See the [recorded work intervals](TIME-LOG.md). They are based on Codex session timestamps. Add any candidate work done separately before submission.

# Slice 1 · Persistence and events

**Budget:** 20 minutes. **Depends on:** Phase 1 design review.

Create a runnable Node.js, TypeScript, Express, and PostgreSQL service with event creation and retrieval.

## Work

- Add package scripts, TypeScript configuration, and the PostgreSQL connection pool. Separate app construction from process startup so tests can start their own server.
- Add a SQL schema for events and reservations. Give reservations an event foreign key, a quantity check from 1 to 4, a lifecycle status check, and a constraint tying `confirmed_at` to confirmed status. Use `timestamptz` for timestamps. Index reservations by event and confirmed reservations by user.
- Implement `POST /events` and `GET /events/{id}`. Validate a nonblank name, an offset-qualified ISO 8601 timestamp, and positive integer capacity within the database column range. Treat the start time as metadata.
- Likely files include `package.json`, `tsconfig.json`, `sql/schema.sql`, and `src/{app,server,db,events}.ts`.

## Acceptance and tests

- Initialize a test database and start the service using reproducible commands.
- Create an event with `201`, then retrieve it with `200` and its full capacity as `available_seats`. Slice 2 adds reservation-aware availability before enabling holds.
- Test malformed input and malformed IDs with `400`, and a well-formed unknown event ID with `404`.

## Review

Get a database connection working early. Check that the schema independently rejects invalid capacity and reservation quantities.

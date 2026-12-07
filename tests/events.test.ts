import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startService, testDatabase } from './support';

test('event API against PostgreSQL', async (t) => {
  const { pool } = await testDatabase(t);
  const baseUrl = await startService(t, pool);
  const event = { name: 'Launch', starts_at: '2026-12-10T15:30:00+05:30', total_seats: 10 };
  const postEvent = (body: string) => fetch(`${baseUrl}/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  });

  await t.test('creates and reads a persistent event with full availability', async () => {
    const created = await postEvent(JSON.stringify(event));
    assert.equal(created.status, 201);
    const record = await created.json();
    assert.ok(Number.isInteger(record.id));
    assert.deepEqual(record, { ...event, id: record.id, starts_at: '2026-12-10T10:00:00.000Z' });

    const response = await fetch(`${baseUrl}/events/${record.id}`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ...record, available_seats: 10 });

    const stored = await pool.query(
      `SELECT total_seats FROM events WHERE id = $1`,
      [record.id],
    );
    assert.equal(stored.rows[0].total_seats, 10);
  });

  await t.test('rejects invalid input without inserting rows', async () => {
    const countEvents = async () => (await pool.query('SELECT count(*) FROM events')).rows[0].count;
    const before = await countEvents();
    const invalid = [
      '{',
      '{}',
      ...[
        { name: ' ' },
        { name: 'bad\0name' },
        { starts_at: '2026-12-10T15:30:00' },
        { starts_at: '2026-02-30T15:30:00Z' },
        { total_seats: 0 },
        { total_seats: 1.5 },
        { total_seats: '10' },
        { total_seats: 2_147_483_648 },
      ].map((fields) => JSON.stringify({ ...event, ...fields })),
    ];
    for (const body of invalid) {
      const response = await postEvent(body);
      assert.equal(response.status, 400, body);
      assert.equal(typeof (await response.json()).error, 'string');
    }
    assert.equal(await countEvents(), before);
  });

  await t.test('distinguishes malformed and unknown event IDs', async () => {
    for (const id of ['nope', '0', '1e2', '2147483648']) {
      const response = await fetch(`${baseUrl}/events/${id}`);
      assert.equal(response.status, 400);
      await response.json();
    }
    const response = await fetch(`${baseUrl}/events/2147483647`);
    assert.equal(response.status, 404);
    await response.json();
  });

  await t.test('enforces capacity and reservation constraints in PostgreSQL', async () => {
    await assert.rejects(pool.query(
      'INSERT INTO events (name, starts_at, total_seats) VALUES ($1, now(), 0)',
      ['Invalid capacity'],
    ), { code: '23514' });

    const { rows: [fixture] } = await pool.query(
      "INSERT INTO events (name, starts_at, total_seats) VALUES ('Constraint fixture', now(), 10) RETURNING id",
    );
    const insertReservation = (eventId: number, quantity: number, status: string) =>
      pool.query(
        "INSERT INTO reservations (event_id, user_id, quantity, status, expires_at) VALUES ($1, 'u1', $2, $3, now())",
        [eventId, quantity, status],
      );
    await assert.rejects(insertReservation(fixture.id, 5, 'held'), { code: '23514' });
    await assert.rejects(insertReservation(fixture.id, 1, 'unknown'), { code: '23514' });
    await assert.rejects(insertReservation(fixture.id, 1, 'confirmed'), { code: '23514' });
    await assert.rejects(insertReservation(2_147_483_647, 1, 'held'), { code: '23503' });
  });
});

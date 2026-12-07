import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEvent, post, startProcess, testDatabase } from './support';

test('50 simultaneous one-seat requests across two processes for 10 seats', async (t) => {
  const { pool, databaseUrl } = await testDatabase(t);
  const services = await Promise.all([startProcess(t, databaseUrl), startProcess(t, databaseUrl)]);
  const eventId = await createEvent(services[0].baseUrl, 10);

  const results = await Promise.all(Array.from({ length: 50 }, async (_, index) => {
    const { baseUrl } = services[index % services.length];
    const response = await post(baseUrl, `/events/${eventId}/holds`, {
      user_id: `concurrent-user-${index}`, quantity: 1,
    });
    return { status: response.status, body: await response.json() };
  }));

  const successes = results.filter(({ status }) => status === 201);
  assert.equal(successes.length, 10);
  assert.equal(results.filter(({ status }) => status === 409).length, 40);

  // This pool has independent connections from both service processes.
  const { rows } = await pool.query<{
    id: number; status: string; quantity: number; active: boolean; total_seats: number;
  }>(`
    SELECT r.id, r.status, r.quantity, r.expires_at > statement_timestamp() AS active, e.total_seats
    FROM reservations r JOIN events e ON e.id = r.event_id
    WHERE r.event_id = $1
    ORDER BY r.id
  `, [eventId]);

  assert.deepEqual(rows.map(({ id }) => id), successes.map(({ body }) => body.hold_id as number).sort((a, b) => a - b));
  assert.equal(rows.every(({ status, active }) => status === 'held' && active), true);
  const reservedSeats = rows.reduce((total, row) => total + row.quantity, 0);
  assert.equal(reservedSeats, rows[0].total_seats);
  assert.equal(reservedSeats, 10);

  const available = await fetch(`${services[0].baseUrl}/events/${eventId}`);
  assert.equal((await available.json()).available_seats, 0);
  t.diagnostic('10 created, 40 conflicts. SQL verified 10 active holds, 10 occupied seats, and matching hold IDs.');
});

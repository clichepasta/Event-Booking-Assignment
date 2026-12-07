import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { inTransaction } from '../src/db';
import { availableSeats } from '../src/inventory';
import { createEvent, placeHold, post, startProcess, startService, testDatabase } from './support';

test('reservation lifecycle against PostgreSQL', async (t) => {
  const { pool } = await testDatabase(t);
  const baseUrl = await startService(t, pool);

  const availability = async (id: number): Promise<number> => {
    const response = await fetch(`${baseUrl}/events/${id}`);
    assert.equal(response.status, 200);
    return (await response.json()).available_seats;
  };

  const release = (id: number) => fetch(`${baseUrl}/holds/${id}`, { method: 'DELETE' });

  await t.test('validates inputs and rejects insufficient inventory without inserting', async () => {
    const eventId = await createEvent(baseUrl, 3);
    const path = `/events/${eventId}/holds`;
    for (const quantity of [0, 5, 1.5, '1']) {
      assert.equal((await post(baseUrl, path, { user_id: 'u1', quantity })).status, 400);
    }
    assert.equal((await post(baseUrl, path, { user_id: ' ', quantity: 1 })).status, 400);
    assert.equal((await post(baseUrl, '/events/2147483647/holds', { user_id: 'u1', quantity: 1 })).status, 404);
    assert.equal((await post(baseUrl, '/holds/invalid/confirm')).status, 400);
    assert.equal((await post(baseUrl, '/holds/2147483647/confirm')).status, 404);
    assert.equal((await release(2_147_483_647)).status, 404);

    const databaseTime = async (): Promise<number> =>
      (await pool.query<{ time: Date }>('SELECT clock_timestamp() AS time')).rows[0].time.getTime();
    const beforeHold = await databaseTime();
    const hold = await placeHold(baseUrl, eventId, 2);
    const afterHold = await databaseTime();
    const expiry = Date.parse(hold.expires_at);
    assert.ok(expiry >= beforeHold + 300_000 && expiry <= afterHold + 300_000);
    assert.equal(await availability(eventId), 1);
    assert.equal((await post(baseUrl, path, { user_id: 'u2', quantity: 2 })).status, 409);
    const { rows } = await pool.query(
      'SELECT id, quantity, expires_at FROM reservations WHERE event_id = $1', [eventId],
    );
    assert.deepEqual(rows.map(({ id, quantity }) => ({ id, quantity })), [{ id: hold.hold_id, quantity: 2 }]);
    assert.equal(rows[0].expires_at.toISOString(), hold.expires_at);
  });

  await t.test('confirms exactly once and lists the booking only for its user', async () => {
    const eventId = await createEvent(baseUrl, 3);
    const hold = await placeHold(baseUrl, eventId, 2, 'user+one');
    const path = `/holds/${hold.hold_id}/confirm`;
    const results = await Promise.all([post(baseUrl, path), post(baseUrl, path)]);
    const bookings = await Promise.all(results.map(async (response) => {
      assert.equal(response.status, 200);
      return response.json();
    }));
    assert.deepEqual(bookings[0], bookings[1]);
    assert.equal(bookings[0].booking_id, hold.hold_id);

    await pool.query("UPDATE reservations SET expires_at = clock_timestamp() - interval '1 second' WHERE id = $1", [hold.hold_id]);
    assert.deepEqual(await (await post(baseUrl, path)).json(), bookings[0]);
    assert.equal(await availability(eventId), 1);
    assert.equal((await release(hold.hold_id)).status, 409);

    assert.deepEqual(await (await fetch(`${baseUrl}/users/user%2Bone/bookings`)).json(), [bookings[0]]);
    assert.deepEqual(await (await fetch(`${baseUrl}/users/other/bookings`)).json(), []);
    const stored = await pool.query(
      "SELECT count(*)::integer AS count, sum(quantity)::integer AS seats FROM reservations WHERE event_id = $1 AND status = 'confirmed'",
      [eventId],
    );
    assert.deepEqual(stored.rows[0], { count: 1, seats: 2 });
  });

  await t.test('releases early and treats expiry equality as free inventory', async () => {
    const eventId = await createEvent(baseUrl, 2);
    const released = await placeHold(baseUrl, eventId, 2);
    assert.equal(await availability(eventId), 0);
    assert.equal((await release(released.hold_id)).status, 204);
    assert.equal((await release(released.hold_id)).status, 204);
    assert.equal((await post(baseUrl, `/holds/${released.hold_id}/confirm`)).status, 409);
    assert.equal(await availability(eventId), 2);

    const expired = await placeHold(baseUrl, eventId, 2);
    await pool.query("UPDATE reservations SET expires_at = clock_timestamp() - interval '1 second' WHERE id = $1", [expired.hold_id]);
    const atBoundary = await pool.query(`
      SELECT (${availableSeats})::integer AS available
      FROM events e CROSS JOIN (
        SELECT expires_at AS cutoff FROM reservations WHERE id = $1
      ) decision
      WHERE e.id = $2
    `, [expired.hold_id, eventId]);
    assert.equal(atBoundary.rows[0].available, 2);
    assert.equal(await availability(eventId), 2);
    assert.equal((await post(baseUrl, `/holds/${expired.hold_id}/confirm`)).status, 410);
    assert.equal((await release(expired.hold_id)).status, 204);
    await placeHold(baseUrl, eventId, 2);
    assert.equal(await availability(eventId), 0);
  });

  await t.test('serializes confirmation versus release', async () => {
    const eventId = await createEvent(baseUrl, 2);
    const hold = await placeHold(baseUrl, eventId, 2);
    const [confirm, cancel] = await Promise.all([
      post(baseUrl, `/holds/${hold.hold_id}/confirm`), release(hold.hold_id),
    ]);
    const { rows: [stored] } = await pool.query(
      'SELECT status, quantity FROM reservations WHERE id = $1', [hold.hold_id],
    );
    assert.equal(stored.quantity, 2);
    if (stored.status === 'confirmed') {
      assert.deepEqual([confirm.status, cancel.status], [200, 409]);
      assert.equal(await availability(eventId), 0);
    } else {
      assert.equal(stored.status, 'released');
      assert.deepEqual([confirm.status, cancel.status], [409, 204]);
      assert.equal(await availability(eventId), 2);
    }
  });

  await t.test('checks expiration after waiting for the event lock', async () => {
    const eventId = await createEvent(baseUrl, 1);
    const hold = await placeHold(baseUrl, eventId);
    const blocker = await pool.connect();
    let confirmation: Promise<Response> | undefined;
    try {
      await blocker.query('BEGIN');
      await blocker.query('SELECT id FROM events WHERE id = $1 FOR UPDATE', [eventId]);
      confirmation = post(baseUrl, `/holds/${hold.hold_id}/confirm`);
      void confirmation.catch(() => {});

      const deadline = Date.now() + 5000;
      let waiting = false;
      while (!waiting && Date.now() < deadline) {
        const { rows } = await blocker.query<{ waiting: boolean }>(`
          SELECT EXISTS (
            SELECT 1 FROM pg_locks
            WHERE NOT granted AND locktype = 'transactionid'
              AND transactionid::text = (txid_current() % 4294967296)::text
          ) AS waiting
        `);
        waiting = rows[0].waiting;
        if (!waiting) await delay(10);
      }
      assert.equal(waiting, true, 'Confirmation must be waiting on the event lock before the deadline changes.');
      // The new deadline is after the request's transaction start but before lock acquisition.
      await blocker.query('UPDATE reservations SET expires_at = clock_timestamp() WHERE id = $1', [hold.hold_id]);
      await blocker.query('COMMIT');
    } finally {
      try {
        await blocker.query('ROLLBACK');
      } finally {
        blocker.release();
      }
    }
    assert.equal((await confirmation).status, 410);
    assert.equal(await availability(eventId), 1);
  });

  await t.test('rolls back earlier writes after a database failure', async () => {
    const eventId = await createEvent(baseUrl, 1);
    await assert.rejects(inTransaction(pool, async (client) => {
      await client.query('SELECT id FROM events WHERE id = $1 FOR UPDATE', [eventId]);
      await client.query(`
        INSERT INTO reservations (event_id, user_id, quantity, status, expires_at)
        VALUES ($1, 'u1', 1, 'held', clock_timestamp() + interval '5 minutes')
      `, [eventId]);
      await client.query('UPDATE events SET total_seats = 0 WHERE id = $1', [eventId]);
    }), { code: '23514' });
    assert.equal(await availability(eventId), 1);
    assert.equal((await pool.query('SELECT id FROM reservations WHERE event_id = $1', [eventId])).rowCount, 0);
    await placeHold(baseUrl, eventId);
  });
});

test('active and confirmed reservations survive an application restart', async (t) => {
  const { databaseUrl } = await testDatabase(t);
  const first = await startProcess(t, databaseUrl);
  const eventId = await createEvent(first.baseUrl, 4);
  const booked = await placeHold(first.baseUrl, eventId, 2);
  const response = await post(first.baseUrl, `/holds/${booked.hold_id}/confirm`);
  assert.equal(response.status, 200);
  await response.json();
  const active = await placeHold(first.baseUrl, eventId);
  await first.stop();

  const second = await startProcess(t, databaseUrl);
  const event = await fetch(`${second.baseUrl}/events/${eventId}`);
  assert.equal((await event.json()).available_seats, 1);
  const list = await fetch(`${second.baseUrl}/users/u1/bookings`);
  assert.deepEqual((await list.json()).map(({ booking_id }: { booking_id: number }) => booking_id), [booked.hold_id]);
  const confirmed = await post(second.baseUrl, `/holds/${active.hold_id}/confirm`);
  assert.equal(confirmed.status, 200);
  assert.equal((await confirmed.json()).booking_id, active.hold_id);
});

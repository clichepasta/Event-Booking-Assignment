import type { Pool } from 'pg';
import { inTransaction } from './db';
import { availableSeats } from './inventory';

interface Hold {
  hold_id: number;
  event_id: number;
  quantity: number;
  expires_at: Date;
}

interface Booking {
  booking_id: number;
  event_id: number;
  user_id: string;
  quantity: number;
  confirmed_at: Date;
}

interface Reservation {
  status: 'held' | 'confirmed' | 'released';
  expired: boolean;
  cutoff: string;
}

type HoldResult = { kind: 'created'; hold: Hold } | { kind: 'missing' | 'insufficient' };
type TransitionResult = { kind: 'confirmed'; booking: Booking }
  | { kind: 'released' | 'missing' | 'expired' | 'conflict' };

const lockEvent = 'SELECT id FROM events WHERE id = $1 FOR UPDATE';
const bookingColumns = 'id AS booking_id, event_id, user_id, quantity, confirmed_at';

export async function createHold(
  pool: Pool, eventId: number, userId: string, quantity: number,
): Promise<HoldResult> {
  return inTransaction(pool, async (client) => {
    const event = await client.query(lockEvent, [eventId]);
    if (event.rowCount === 0) return { kind: 'missing' };

    // A separate statement after the lock sees the preceding writer's commit.
    const { rows: [hold] } = await client.query<Hold>(`
      WITH decision AS MATERIALIZED (SELECT clock_timestamp() AS cutoff)
      INSERT INTO reservations (event_id, user_id, quantity, status, expires_at)
      SELECT e.id, $2, $3::integer, 'held', cutoff + interval '5 minutes'
      FROM events e CROSS JOIN decision
      WHERE e.id = $1 AND (${availableSeats}) >= $3::integer
      RETURNING id AS hold_id, event_id, quantity, expires_at
    `, [eventId, userId, quantity]);

    return hold ? { kind: 'created', hold } : { kind: 'insufficient' };
  });
}

export async function transitionHold(
  pool: Pool, holdId: number, action: 'confirm' | 'release',
): Promise<TransitionResult> {
  return inTransaction(pool, async (client) => {
    // event_id is immutable. Read it without taking a reservation lock.
    const { rows: [owner] } = await client.query<{ event_id: number }>(
      'SELECT event_id FROM reservations WHERE id = $1', [holdId],
    );
    if (!owner) return { kind: 'missing' };

    await client.query(lockEvent, [owner.event_id]);
    const { rows: [hold] } = await client.query<Reservation>(`
      WITH decision AS MATERIALIZED (SELECT clock_timestamp() AS cutoff)
      SELECT status,
             expires_at <= cutoff AS expired, cutoff::text
      FROM reservations CROSS JOIN decision
      WHERE id = $1
    `, [holdId]);

    if (!hold) return { kind: 'missing' };
    if (hold.status === 'confirmed') {
      if (action === 'release') return { kind: 'conflict' };
      const { rows: [booking] } = await client.query<Booking>(
        `SELECT ${bookingColumns} FROM reservations WHERE id = $1`, [holdId],
      );
      return { kind: 'confirmed', booking };
    }
    if (hold.status === 'released') {
      return { kind: action === 'release' ? 'released' : 'conflict' };
    }
    if (hold.expired) {
      return { kind: action === 'release' ? 'released' : 'expired' };
    }
    if (action === 'release') {
      await client.query("UPDATE reservations SET status = 'released' WHERE id = $1", [holdId]);
      return { kind: 'released' };
    }

    const { rows: [booking] } = await client.query<Booking>(`
      UPDATE reservations SET status = 'confirmed', confirmed_at = $2::timestamptz
      WHERE id = $1
      RETURNING ${bookingColumns}
    `, [holdId, hold.cutoff]);
    return { kind: 'confirmed', booking };
  });
}

export async function listBookings(pool: Pool, userId: string): Promise<Booking[]> {
  const { rows } = await pool.query<Booking>(`
    SELECT ${bookingColumns}
    FROM reservations
    WHERE user_id = $1 AND status = 'confirmed'
    ORDER BY id
  `, [userId]);
  return rows;
}

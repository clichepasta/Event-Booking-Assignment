import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';

import { availableSeats } from './inventory';
import { maxPostgresInteger, parseId } from './validation';

const eventInput = z.object({
  name: z.string().trim().min(1).refine((name) => !name.includes('\0')),
  starts_at: z.iso.datetime({ offset: true })
    .transform((value) => new Date(value))
    .refine((value) => value.getUTCFullYear() >= 1 && value.getUTCFullYear() <= 9999),
  total_seats: z.number().int().min(1).max(maxPostgresInteger),
});

interface EventRow {
  id: number;
  name: string;
  starts_at: Date;
  total_seats: number;
}

export function createEventsRouter(pool: Pool): Router {
  const router = Router();

  router.post('/', async (req, res) => {
    const input = eventInput.safeParse(req.body);
    if (!input.success) {
      res.status(400).json({ error: 'Expected a nonblank name, an ISO 8601 starts_at with a timezone, and a positive integer total_seats.' });
      return;
    }

    const { name, starts_at, total_seats } = input.data;
    const result = await pool.query<EventRow>(
      'INSERT INTO events (name, starts_at, total_seats) VALUES ($1, $2, $3) RETURNING id, name, starts_at, total_seats',
      [name, starts_at.toISOString(), total_seats],
    );
    res.status(201).json(result.rows[0]);
  });

  router.get('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    if (id === null) {
      res.status(400).json({ error: 'Invalid event ID.' });
      return;
    }

    const result = await pool.query<EventRow & { available_seats: number }>(`
      SELECT e.id, e.name, e.starts_at, e.total_seats, (${availableSeats})::integer AS available_seats
      FROM events e CROSS JOIN (SELECT statement_timestamp() AS cutoff) decision
      WHERE e.id = $1
    `, [id]);
    const event = result.rows[0];
    if (!event) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }

    res.json(event);
  });

  return router;
}

import type { Express, RequestHandler } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import { createHold, listBookings, transitionHold } from './reservations';
import { parseId, userId } from './validation';

const holdInput = z.object({ user_id: userId, quantity: z.number().int().min(1).max(4) });

export function registerReservationRoutes(app: Express, pool: Pool): void {
  app.post('/events/:id/holds', async (req, res) => {
    const eventId = parseId(req.params.id);
    const input = holdInput.safeParse(req.body);
    if (eventId === null || !input.success) {
      res.status(400).json({ error: 'Expected a valid event ID, nonblank user_id, and integer quantity from 1 to 4.' });
      return;
    }

    const result = await createHold(pool, eventId, input.data.user_id, input.data.quantity);
    if (result.kind === 'created') res.status(201).json(result.hold);
    else if (result.kind === 'missing') res.status(404).json({ error: 'Event not found.' });
    else res.status(409).json({ error: 'Insufficient seats.' });
  });

  const handleTransition = (action: 'confirm' | 'release'): RequestHandler<{ id: string }> =>
    async (req, res) => {
      const holdId = parseId(req.params.id);
      if (holdId === null) {
        res.status(400).json({ error: 'Invalid hold ID.' });
        return;
      }

      const result = await transitionHold(pool, holdId, action);
      switch (result.kind) {
        case 'confirmed': res.json(result.booking); break;
        case 'released': res.status(204).end(); break;
        case 'missing': res.status(404).json({ error: 'Hold not found.' }); break;
        case 'expired': res.status(410).json({ error: 'Hold has expired.' }); break;
        case 'conflict': res.status(409).json({ error: 'Hold cannot make this transition.' }); break;
      }
    };

  app.post('/holds/:id/confirm', handleTransition('confirm'));
  app.delete('/holds/:id', handleTransition('release'));

  app.get('/users/:user_id/bookings', async (req, res) => {
    const input = userId.safeParse(req.params.user_id);
    if (!input.success) {
      res.status(400).json({ error: 'Expected a nonblank user_id.' });
      return;
    }
    res.json(await listBookings(pool, input.data));
  });
}

import express from 'express';
import type { ErrorRequestHandler, Express } from 'express';
import type { Pool } from 'pg';
import { createEventsRouter } from './events';
import { registerReservationRoutes } from './reservation-routes';

const handleError: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof SyntaxError && 'type' in error && error.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Malformed JSON.' });
    return;
  }

  if (error instanceof Error && 'type' in error && error.type === 'entity.too.large') {
    res.status(413).json({ error: 'Request body too large.' });
    return;
  }

  if (error instanceof URIError) {
    res.status(400).json({ error: 'Malformed URL.' });
    return;
  }

  console.error(error);
  res.status(500).json({ error: 'Internal server error.' });
};

export function createApp(pool: Pool): Express {
  const app = express();
  app.use(express.json());
  app.use('/events', createEventsRouter(pool));
  registerReservationRoutes(app, pool);
  app.use((_req, res) => {
    res.status(404).json({ error: 'Route not found.' });
  });
  app.use(handleError);
  return app;
}

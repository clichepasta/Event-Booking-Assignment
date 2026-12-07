import type { AddressInfo } from 'node:net';
import { createApp } from './app';
import { createPool } from './db';

async function start(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required.');
  }

  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error('PORT must be an integer from 0 to 65535.');
  }

  const pool = createPool(databaseUrl);
  try {
    await pool.query('SELECT 1');
  } catch (error) {
    await pool.end();
    throw error;
  }

  pool.on('error', (error) => console.error('Idle database connection error', error));
  const server = createApp(pool).listen(port, () => {
    console.log(`Event booking service listening on port ${(server.address() as AddressInfo).port}`);
  });

  server.once('error', (error) => {
    console.error(error);
    process.exitCode = 1;
    void pool.end();
  });

  const stop = (): void => {
    server.close(() => {
      void pool.end();
    });
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}

void start().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});

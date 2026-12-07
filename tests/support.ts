import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import type { TestContext } from 'node:test';
import type { Pool } from 'pg';
import { createApp } from '../src/app';
import { createPool } from '../src/db';

export async function testDatabase(t: TestContext) {
  const databaseUrl = process.env.TEST_DATABASE_URL;
  assert.ok(databaseUrl, 'Set TEST_DATABASE_URL to a dedicated PostgreSQL test database.');

  const schema = `booking_test_${randomUUID().replaceAll('-', '')}`;
  const admin = createPool(databaseUrl);
  const testUrl = new URL(databaseUrl);
  testUrl.searchParams.set('options', `-c search_path=${schema}`);
  const pool = createPool(testUrl.toString());

  t.after(async () => {
    try {
      await pool.end();
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    } finally {
      await admin.end();
    }
  });
  await admin.query(`CREATE SCHEMA "${schema}"`);
  const schemaSql = await readFile(resolve('sql/schema.sql'), 'utf8');
  const client = await pool.connect();
  try {
    await client.query(schemaSql);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  return { pool, databaseUrl: testUrl.toString() };
}

export async function startService(t: TestContext, pool: Pool): Promise<string> {
  const server = createApp(pool).listen(0, '127.0.0.1');
  t.after(async () => {
    if (server.listening) {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => error ? reject(error) : resolve()),
      );
    }
  });
  await once(server, 'listening');
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

export async function startProcess(t: TestContext, databaseUrl: string) {
  const child = spawn(process.execPath, [resolve('dist/src/server.js')], {
    env: { ...process.env, DATABASE_URL: databaseUrl, PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (data: string) => { stderr += data; });
  const exited = once(child, 'exit');
  // A spawn error is also reported by the startup promise below.
  void exited.catch(() => {});

  async function stop(): Promise<void> {
    if (child.exitCode === null && child.signalCode === null && child.pid !== undefined) {
      child.kill('SIGTERM');
      await exited;
    }
  }

  t.after(stop);
  const output = createInterface({ input: child.stdout });
  const baseUrl = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Service startup timed out: ${stderr}`));
    }, 5000);
    child.once('error', (error) => { clearTimeout(timer); reject(error); });
    child.once('close', () => {
      clearTimeout(timer);
      reject(new Error(`Service exited before startup: ${stderr}`));
    });
    output.on('line', (line) => {
      const match = /^Event booking service listening on port (\d+)$/.exec(line);
      if (match) {
        clearTimeout(timer);
        resolve(`http://127.0.0.1:${match[1]}`);
      }
    });
  });

  return { baseUrl, stop };
}

export function post(baseUrl: string, path: string, body?: unknown): Promise<Response> {
  return fetch(baseUrl + path, {
    method: 'POST',
    ...(body === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    signal: AbortSignal.timeout(10000),
  });
}

export async function createEvent(baseUrl: string, capacity: number): Promise<number> {
  const response = await post(baseUrl, '/events', {
    name: 'Test event', starts_at: '2026-12-10T10:00:00Z', total_seats: capacity,
  });
  assert.equal(response.status, 201);
  return (await response.json()).id;
}

export async function placeHold(baseUrl: string, eventId: number, quantity = 1, user = 'u1') {
  const response = await post(baseUrl, `/events/${eventId}/holds`, { user_id: user, quantity });
  assert.equal(response.status, 201);
  return await response.json() as { hold_id: number; expires_at: string };
}

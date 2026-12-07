import { Pool } from 'pg';
import type { PoolClient } from 'pg';

export function createPool(connectionString: string): Pool {
  return new Pool({ connectionString });
}

export async function inTransaction<T>(
  pool: Pool, work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let discardClient = false;
  try {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      discardClient = true;
    }
    throw error;
  } finally {
    client.release(discardClient);
  }
}

const { readFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const { Client } = require('pg');

async function initialize() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');

  const schema = await readFile(resolve(__dirname, '../sql/schema.sql'), 'utf8');
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(schema);
    console.log('Database schema initialized.');
  } finally {
    await client.end();
  }
}

void initialize().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

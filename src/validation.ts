import { z } from 'zod';

export const maxPostgresInteger = 2_147_483_647;

export function parseId(value: string): number | null {
  const id = Number(value);
  return /^[1-9][0-9]*$/.test(value) && id <= maxPostgresInteger ? id : null;
}

export const userId = z.string().refine((value) => value.trim().length > 0 && !value.includes('\0'));

import { test, expect } from 'vitest';
import { hashPassword, verifyPassword } from '../src/password.js';

// Unit: pure function, the HTTP contract is covered by the login evals.
test('verifyPassword accepts the right password and rejects wrong or malformed hashes', async () => {
  const h = await hashPassword('clave-correcta');
  expect(await verifyPassword('clave-correcta', h)).toBe(true);
  expect(await verifyPassword('otra-clave', h)).toBe(false);
  for (const bad of [null, '', 'plain', 'scrypt$$', 'bcrypt$aa$bb']) expect(await verifyPassword('x', bad)).toBe(false);
});

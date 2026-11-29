// Unit: pure validation rules, boundaries the black-box evals only sample.
import { describe, test, expect } from 'vitest';
import { validateRegistration } from '../src/validation.js';

const run = (email, password = 'clave123') => validateRegistration({ email, password });

describe('validateRegistration', () => {
  test('lowercases an accepted email', () => {
    expect(run('Ana@Facultad.Example')).toMatchObject({ ok: true, email: 'ana@facultad.example' });
  });
  test.each(['a@gmail.com', 'a@sub.facultad.example', 'a@facultad.example.com', 'josé@facultad.example', '@facultad.example', 'nodomain', `${'a'.repeat(65)}@facultad.example`, 'a@b@facultad.example'])(
    'rejects %s', (e) => expect(run(e)).toMatchObject({ ok: false, error: 'email_domain' }));
  test('accepts the 64-char local part boundary', () => {
    expect(run(`${'a'.repeat(64)}@facultad.example`).ok).toBe(true);
  });
  test('password boundaries 7/8 and 128/129', () => {
    expect(run('a@facultad.example', 'a'.repeat(7))).toMatchObject({ error: 'password_short' });
    expect(run('a@facultad.example', 'a'.repeat(8)).ok).toBe(true);
    expect(run('a@facultad.example', 'a'.repeat(128)).ok).toBe(true);
    expect(run('a@facultad.example', 'a'.repeat(129))).toMatchObject({ error: 'password_long' });
  });
  test('required fields and email-before-password order', () => {
    expect(validateRegistration({})).toMatchObject({ error: 'email_required' });
    expect(run('a@facultad.example', '')).toMatchObject({ error: 'password_required' });
    expect(run('a@gmail.com', 'x')).toMatchObject({ error: 'email_domain' });
    expect(run('a@gmail.com', '')).toMatchObject({ error: 'email_domain' });
  });
});

describe('validation messages', () => {
  test('exact strings', () => {
    expect(validateRegistration({})).toMatchObject({ message: 'Ingresá tu mail.' });
    expect(run('a@gmail.com')).toMatchObject({ message: 'Solo se aceptan mails @facultad.example.' });
    expect(run('a@facultad.example', '')).toMatchObject({ message: 'Ingresá una contraseña.' });
    expect(run('a@facultad.example', 'a'.repeat(7))).toMatchObject({ message: 'La contraseña debe tener al menos 8 caracteres.' });
    expect(run('a@facultad.example', 'a'.repeat(129))).toMatchObject({ message: 'La contraseña no puede superar los 128 caracteres.' });
  });
});

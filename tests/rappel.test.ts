import { expect, it, vi } from 'vitest';
vi.mock('cloudflare:workers', () => ({ DurableObject: class {} }));

it('trouve le prochain 18 h 30 de Paris, été comme hiver', async () => {
  const { prochainRappel } = await import('../src/serveur/maison');
  const de = (s: string) => new Date(prochainRappel(Date.parse(s))).toISOString();
  expect(de('2026-12-23T08:00:00Z')).toBe('2026-12-23T17:30:00.000Z');
  expect(de('2026-12-23T17:30:00Z')).toBe('2026-12-24T17:30:00.000Z');
  expect(de('2026-07-01T08:00:00Z')).toBe('2026-07-01T16:30:00.000Z');
  expect(de('2026-10-24T17:00:00Z')).toBe('2026-10-25T17:30:00.000Z');
  expect(de('2026-12-31T23:30:00Z')).toBe('2027-01-01T17:30:00.000Z');
});

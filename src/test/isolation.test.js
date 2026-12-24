import { expect, it } from 'vitest';
import { configured, supabase } from '../data';
it('forces sample mode independently of local or inherited credentials', () => {
  expect(import.meta.env.VITE_SUPABASE_URL).toBe('');
  expect(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY).toBe('');
  expect(configured).toBe(false);
  expect(supabase).toBe(null);
});
it('fails closed if a local test tries to use the network', () => {
  expect(() => fetch('https://example.invalid')).toThrow('Network access is forbidden');
  expect(() => new XMLHttpRequest()).toThrow('Network access is forbidden');
  expect(() => new WebSocket('wss://example.invalid')).toThrow('Network access is forbidden');
});

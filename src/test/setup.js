import { vi } from 'vitest';

// Local tests must fail immediately if production clients or networking are used.
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => {
    throw new Error('Supabase clients are forbidden in local tests. Use test:live explicitly.');
  },
}));
const blocked = () => { throw new Error('Network access is forbidden in local tests.'); };
globalThis.fetch = blocked;
globalThis.XMLHttpRequest = class { constructor() { blocked(); } };
globalThis.WebSocket = class { constructor() { blocked(); } };

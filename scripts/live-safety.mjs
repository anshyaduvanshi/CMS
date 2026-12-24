export function validateLiveTarget(env, applicationUrl = '') {
  const required = ['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY','TEST_PROJECT_REF','TEST_A_EDITOR_EMAIL','TEST_A_EDITOR_PASSWORD','TEST_B_EDITOR_EMAIL','TEST_B_EDITOR_PASSWORD'];
  for (const key of required) if (!env[key]) throw new Error(`Missing ${key}. Fill .env.test.local locally.`);
  if (env.TEST_DISPOSABLE_PROJECT_ACK !== 'disposable-project-only') throw new Error('Explicit disposable-project acknowledgment required.');
  const url = new URL(env.SUPABASE_URL);
  if (url.origin !== `https://${env.TEST_PROJECT_REF}.supabase.co`) throw new Error('Test project reference does not match the target URL.');
  if (applicationUrl && url.origin === new URL(applicationUrl).origin) throw new Error('Refusing to test the application project. Use a separate disposable project.');
  if (env.TEST_A_EDITOR_EMAIL !== 'cms-isolation-a@example.com' || env.TEST_B_EDITOR_EMAIL !== 'cms-isolation-b@example.com') throw new Error('Use the dedicated fixture accounts from the setup guide.');
  if (!['1','2'].includes(env.TEST_SCHEMA_VERSION || '1')) throw new Error('TEST_SCHEMA_VERSION must be 1 or 2.');
}
export const fixtures = [
  { id: 'a1100000-0000-4000-8000-000000000001', slug: 'cms-isolation-a', email: 'cms-isolation-a@example.com' },
  { id: 'b2200000-0000-4000-8000-000000000002', slug: 'cms-isolation-b', email: 'cms-isolation-b@example.com' },
];

import { expect, it } from 'vitest';
import { validateLiveTarget } from '../../scripts/live-safety.mjs';
const env = { SUPABASE_URL:'https://disposable.supabase.co',SUPABASE_PUBLISHABLE_KEY:'public-test-placeholder',TEST_PROJECT_REF:'disposable',TEST_A_EDITOR_EMAIL:'cms-isolation-a@example.com',TEST_B_EDITOR_EMAIL:'cms-isolation-b@example.com',TEST_A_EDITOR_PASSWORD:'test-only',TEST_B_EDITOR_PASSWORD:'test-only',TEST_DISPOSABLE_PROJECT_ACK:'disposable-project-only' };
it('requires explicit disposable target and dedicated users',()=>{
  expect(()=>validateLiveTarget(env,'https://application.supabase.co')).not.toThrow();
  expect(()=>validateLiveTarget({...env,TEST_DISPOSABLE_PROJECT_ACK:''})).toThrow('acknowledgment');
  expect(()=>validateLiveTarget({...env,TEST_PROJECT_REF:'different'})).toThrow('reference');
  expect(()=>validateLiveTarget({...env,TEST_A_EDITOR_EMAIL:'real@example.com'})).toThrow('fixture');
});
it('refuses to run against the configured application project',()=>{
  expect(()=>validateLiveTarget(env,env.SUPABASE_URL)).toThrow('application project');
});

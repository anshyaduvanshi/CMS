import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  updateUser: vi.fn(),
}));
vi.mock('./data', () => ({ supabase: { auth } }));
import { Login, ResetPassword } from './Auth';
beforeEach(() => {
  vi.resetAllMocks();
});
afterEach(cleanup);
it('uses Supabase password authentication and shows failures', async () => {
  auth.signInWithPassword.mockResolvedValue({
    error: { message: 'Invalid login credentials' },
  });
  const user = userEvent.setup();
  render(<Login />);
  await user.type(screen.getByLabelText('Email'), 'editor@example.com');
  await user.type(screen.getByLabelText('Password'), 'test-password');
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(auth.signInWithPassword).toHaveBeenCalledWith({
    email: 'editor@example.com',
    password: 'test-password',
  });
  expect(await screen.findByRole('alert')).toHaveProperty(
    'textContent',
    'Invalid login credentials',
  );
});
it('requests a reset with the recovery callback and does not reveal account existence', async () => {
  auth.resetPasswordForEmail.mockResolvedValue({ error: null });
  const user = userEvent.setup();
  render(<Login />);
  await user.click(screen.getByRole('button', { name: 'Forgot password?' }));
  await user.type(screen.getByLabelText('Email'), 'editor@example.com');
  await user.click(screen.getByRole('button', { name: 'Send reset link' }));
  expect(auth.resetPasswordForEmail).toHaveBeenCalledWith(
    'editor@example.com',
    { redirectTo: `${window.location.origin}/reset-password` },
  );
  expect(await screen.findByRole('status')).toHaveProperty(
    'textContent',
    'If this email has an account, a password reset link will arrive shortly.',
  );
});
it('requires matching passwords and retains the recovery form on server failure', async () => {
  auth.updateUser
    .mockResolvedValueOnce({ error: { message: 'Recovery session expired' } })
    .mockResolvedValueOnce({ error: null });
  const done = vi.fn();
  const user = userEvent.setup();
  render(<ResetPassword onDone={done} />);
  await user.type(screen.getByLabelText('New password'), 'new-test-password');
  await user.type(
    screen.getByLabelText('Confirm password'),
    'different-password',
  );
  await user.click(screen.getByRole('button', { name: 'Update password' }));
  expect(auth.updateUser).not.toHaveBeenCalled();
  await user.clear(screen.getByLabelText('Confirm password'));
  await user.type(
    screen.getByLabelText('Confirm password'),
    'new-test-password',
  );
  await user.click(screen.getByRole('button', { name: 'Update password' }));
  expect(await screen.findByRole('alert')).toHaveProperty(
    'textContent',
    'Recovery session expired',
  );
  expect(done).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Update password' }));
  await waitFor(() => expect(done).toHaveBeenCalledOnce());
});

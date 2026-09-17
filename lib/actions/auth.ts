'use server';

import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';

export async function signIn(_prevState: unknown, formData: FormData) {
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');

  if (!email || !password) {
    return { error: 'Please enter both email and password.' };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: error.message || 'Invalid email or password.' };
  }

  redirect('/discover');
}

export async function signUp(_prevState: unknown, formData: FormData) {
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');

  if (!email || !password) {
    return { error: 'Please enter both email and password.', needsConfirmation: false };
  }

  if (password.length < 8) {
    return { error: 'Password must be at least 8 characters.', needsConfirmation: false };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email, password });

  if (error) {
    return { error: error.message || 'Sign-up failed.', needsConfirmation: false };
  }

  if (data.user && !data.session) {
    return { success: true, needsConfirmation: true, message: 'Please check your email to confirm your account.' };
  }

  redirect('/discover');
}

// The SSR client propagates session-cookie deletions to the action response.
export async function signOut(): Promise<{ error: string } | never> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) return { error: 'Unable to sign out. Please try again.' };
  } catch {
    return { error: 'Unable to sign out. Please try again.' };
  }
  redirect('/login');
}

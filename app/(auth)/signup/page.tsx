'use client';

import { ArrowRight, CheckCircle2, Loader2, Mail } from 'lucide-react';
import Link from 'next/link';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useActionState } from 'react';
import { signUp } from '@/lib/actions/auth';

export default function SignupPage() {
  const [state, action, pending] = useActionState(signUp, null);

  if (state && 'needsConfirmation' in state && state.needsConfirmation) {
    return (
      <div className="w-full animate-in fade-in slide-in-from-bottom-3 duration-500">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-500/20 mb-5">
          <Mail className="h-6 w-6 text-indigo-300" />
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-white">Check your email</h1>
        <p className="mt-1.5 text-sm text-zinc-300">
          We&apos;ve sent a confirmation link to your inbox. Click the link to finish setting up your account.
        </p>
        <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-zinc-700/60 bg-zinc-900/40 p-4">
          <CheckCircle2 className="h-5 w-5 flex-shrink-0 text-emerald-400 mt-0.5" />
          <p className="text-xs text-zinc-300 leading-relaxed">
            Once confirmed, you&apos;ll be redirected straight to your discovery feed. The link expires in 24 hours.
          </p>
        </div>
        <p className="mt-6 text-center text-sm text-zinc-400">
          Already a member?{' '}
          <Link href="/login" className="font-semibold text-indigo-300 hover:text-indigo-200 transition-colors">Log in</Link>
        </p>
      </div>
    );
  }

  return (
    <div className="w-full animate-in fade-in slide-in-from-bottom-3 duration-500">
      <h1 className="text-2xl font-extrabold tracking-tight text-white">Create your account</h1>
      <p className="mt-1.5 text-sm text-zinc-300">Two minutes from now, you&apos;ll be swiping through roles.</p>

      <form className="mt-7 space-y-4" action={action}>
        <Input
          id="email"
          name="email"
          type="email"
          label="Email"
          placeholder="you@example.com"
          required
          autoComplete="email"
        />
        <Input
          id="password"
          name="password"
          type="password"
          label="Password"
          placeholder="At least 8 characters"
          required
          autoComplete="new-password"
          minLength={8}
        />
        {state?.error && (
          <p className="text-sm text-rose-400 font-medium">{state.error}</p>
        )}
        <Button type="submit" size="lg" fullWidth disabled={pending}>
          {pending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Creating account…
            </>
          ) : (
            <>
              Create account
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </Button>
      </form>

      <p className="mt-6 text-xs text-zinc-500 text-center">
        By creating an account, you agree to our Terms and Privacy Policy.
      </p>
      <p className="mt-3 text-center text-sm text-zinc-400">
        Already a member?{' '}
        <Link href="/login" className="font-semibold text-indigo-300 hover:text-indigo-200 transition-colors">Log in</Link>
      </p>
    </div>
  );
}

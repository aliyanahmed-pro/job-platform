'use client';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

export default function SignupPage() {
  return (
    <div className="w-full animate-in fade-in slide-in-from-bottom-3 duration-500">
      <h1 className="text-2xl font-extrabold tracking-tight text-white">Create your account</h1>
      <p className="mt-1.5 text-sm text-zinc-300">Two minutes from now, you&apos;ll be swiping through roles.</p>

      <form
        className="mt-7 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          // Mock: redirect to discover after a brief delay
          window.location.href = '/discover';
        }}
      >
        <Input
          id="name"
          name="name"
          type="text"
          label="Full name"
          placeholder="Your name"
          required
          autoComplete="name"
        />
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
        <Button type="submit" size="lg" fullWidth>
          Create account
          <ArrowRight className="h-4 w-4" />
        </Button>
      </form>

      <p className="mt-6 text-xs text-zinc-500 text-center">
        By creating an account, you agree to our Terms and Privacy Policy.
      </p>
      <p className="mt-3 text-center text-sm text-zinc-400">
        Already a member?{' '}
        <Link href="/auth/login" className="font-semibold text-indigo-300 hover:text-indigo-200 transition-colors">Log in</Link>
      </p>
    </div>
  );
}

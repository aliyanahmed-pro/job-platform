'use client';
import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

export default function LoginPage() {
  return (
    <div className="w-full animate-in fade-in slide-in-from-bottom-3 duration-500">
      <h1 className="text-2xl font-extrabold tracking-tight text-white">Welcome back</h1>
      <p className="mt-1.5 text-sm text-zinc-300">Log in to your job-hunting workspace.</p>

      <form
        className="mt-7 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          // Mock: redirect to discover after a brief delay
          window.location.href = '/discover';
        }}
      >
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
          placeholder="Enter your password"
          required
          autoComplete="current-password"
        />
        <Button type="submit" size="lg" fullWidth>
          Log in
          <ArrowRight className="h-4 w-4" />
        </Button>
      </form>

      <div className="mt-6 flex items-center justify-between text-xs">
        <a href="#" className="text-zinc-400 hover:text-white transition-colors">Forgot password?</a>
      </div>
      <p className="mt-6 text-center text-sm text-zinc-400">
        New here?{' '}
        <Link href="/auth/signup" className="font-semibold text-indigo-300 hover:text-indigo-200 transition-colors">Sign up</Link>
      </p>
    </div>
  );
}

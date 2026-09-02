import { Sparkles } from 'lucide-react';
import Link from 'next/link';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-zinc-950 via-zinc-900 to-indigo-950 relative overflow-hidden">
      {/* Ambient blobs */}
      <div className="absolute top-0 right-0 h-[30rem] w-[30rem] -translate-y-1/4 translate-x-1/4 rounded-full bg-gradient-to-br from-indigo-500/20 to-violet-600/10 blur-[100px]" />
      <div className="absolute bottom-0 left-0 h-[24rem] w-[24rem] translate-y-1/4 -translate-x-1/3 rounded-full bg-gradient-to-tr from-rose-500/10 to-amber-500/10 blur-[80px]" />

      <div className="relative z-10 flex w-full max-w-md flex-col px-6 py-6">
        {/* Logo */}
        <div className="mb-10 flex items-center gap-2.5">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/25">
              <Sparkles className="h-5 w-5 text-white" />
            </div>
            <span className="text-xl font-extrabold tracking-tight text-white">JobSeek</span>
          </Link>
        </div>
        <main>{children}</main>
        <p className="mt-8 text-center text-xs text-zinc-500">
          No account? No problem — your data stays local until you decide.
        </p>
      </div>
    </div>
  );
}

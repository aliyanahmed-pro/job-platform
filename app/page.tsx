import Link from 'next/link';
import {
  ArrowRight,
  Check,
  Sparkles,
  Zap,
  Shield,
  Heart,
  Compass,
  Star,
  Brain,
  Target,
  TrendingUp,
} from 'lucide-react';

export default function Home() {
  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-white text-zinc-900 dark:bg-zinc-950 dark:text-white">
      {/* Decorative gradients */}
      <div className="pointer-events-none absolute -top-40 right-0 h-[36rem] w-[36rem] rounded-full bg-gradient-to-br from-indigo-300/30 to-violet-300/20 blur-3xl dark:from-indigo-500/20 dark:to-violet-500/10" />
      <div className="pointer-events-none absolute top-1/2 -left-20 h-[30rem] w-[30rem] rounded-full bg-gradient-to-tr from-rose-200/20 to-amber-100/20 blur-3xl dark:from-rose-500/10 dark:to-amber-500/5" />

      {/* Navigation */}
      <header className="relative z-10">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-6 sm:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/25">
              <Compass className="h-5 w-5 text-white" />
            </div>
            <span className="text-lg font-extrabold tracking-tight">JobSeek</span>
          </Link>
          <nav className="hidden items-center gap-8 text-sm font-medium text-zinc-600 md:flex dark:text-zinc-300">
            <Link href="#features" className="hover:text-zinc-900 dark:hover:text-white">Features</Link>
            <Link href="#how" className="hover:text-zinc-900 dark:hover:text-white">How it works</Link>
            <Link href="#testimonials" className="hover:text-zinc-900 dark:hover:text-white">Stories</Link>
          </nav>
          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className="hidden rounded-xl px-4 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 sm:inline-block dark:text-zinc-200 dark:hover:bg-zinc-900"
            >
              Sign In
            </Link>
            <Link
              href="/signup"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-zinc-900 px-4 text-sm font-semibold text-white shadow-lg shadow-zinc-900/20 transition-all hover:bg-zinc-800 active:scale-[0.98] dark:bg-white dark:text-zinc-950 dark:shadow-white/10 dark:hover:bg-zinc-100"
            >
              Get started
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <main className="relative z-10">
        <section className="mx-auto max-w-7xl px-6 pb-20 pt-12 sm:px-8 sm:pt-16 md:pt-24">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <div>
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-indigo-100 bg-indigo-50/50 px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:border-indigo-500/20 dark:bg-indigo-500/10 dark:text-indigo-300">
                <Sparkles className="h-3 w-3" />
                <span>AI-assisted job discovery, your way</span>
              </div>
              <h1 className="text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl md:text-6xl">
                Job hunting that{' '}
                <span className="relative inline-block bg-gradient-to-r from-indigo-600 via-violet-600 to-rose-500 bg-clip-text text-transparent">
                  finally feels
                </span>{' '}
                like progress.
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-zinc-600 dark:text-zinc-300">
                Swipe through curated roles, save what excites you, and track every application in one focused pipeline. No bots applying on your behalf. No noise. Just clarity.
              </p>
              <div className="mt-8 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
                <Link
                  href="/signup"
                  className="inline-flex h-12 items-center gap-2 rounded-xl bg-indigo-600 px-6 text-sm font-semibold text-white shadow-lg shadow-indigo-600/30 transition-all hover:bg-indigo-700 hover:shadow-indigo-600/40 active:scale-[0.98]"
                >
                  Start discovering jobs
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="#how"
                  className="inline-flex h-12 items-center gap-2 rounded-xl border border-zinc-200 bg-white/60 px-6 text-sm font-semibold text-zinc-700 backdrop-blur transition-all hover:bg-white dark:border-zinc-700 dark:bg-zinc-900/50 dark:text-zinc-200 dark:hover:bg-zinc-900"
                >
                  See how it works
                </Link>
              </div>
              <div className="mt-8 flex items-center gap-6 text-sm text-zinc-500 dark:text-zinc-400">
                <span className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-500" /> Free forever
                </span>
                <span className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-500" /> No credit card
                </span>
                <span className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-500" /> 2 min setup
                </span>
              </div>
            </div>

            {/* Decorative card stack */}
            <div className="relative h-[28rem] sm:h-[34rem]">
              <div className="absolute right-4 top-4 h-64 w-full max-w-sm rotate-3 rounded-2xl border border-zinc-100 bg-gradient-to-br from-white to-zinc-50 p-6 shadow-2xl shadow-zinc-900/10 dark:border-zinc-700 dark:from-zinc-900 dark:to-zinc-950 dark:shadow-black/50 sm:right-12 sm:top-6">
                <div className="flex items-start gap-3">
                  <img src="https://logo.clearbit.com/stripe.com" alt="Stripe" className="h-10 w-10 rounded-lg" />
                  <div>
                    <h3 className="font-bold">Senior Frontend Engineer</h3>
                    <p className="text-sm text-zinc-500">Stripe · Remote</p>
                  </div>
                </div>
                <div className="mt-4 space-y-2">
                  <div className="h-2 rounded-full bg-zinc-100 dark:bg-zinc-800" />
                  <div className="h-2 w-3/4 rounded-full bg-zinc-100 dark:bg-zinc-800" />
                </div>
                <div className="mt-4 flex gap-2">
                  <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[10px] font-bold text-teal-700 dark:bg-teal-950/40 dark:text-teal-300">Remote</span>
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300">Full-time</span>
                </div>
              </div>
              <div className="absolute -bottom-4 left-0 h-64 w-full max-w-sm -rotate-2 rounded-2xl border border-zinc-100 bg-gradient-to-br from-white to-zinc-50 p-6 shadow-2xl shadow-zinc-900/10 dark:border-zinc-700 dark:from-zinc-900 dark:to-zinc-950 dark:shadow-black/50 sm:left-6">
                <div className="flex items-start gap-3">
                  <img src="https://logo.clearbit.com/notion.so" alt="Notion" className="h-10 w-10 rounded-lg" />
                  <div>
                    <h3 className="font-bold">Frontend Engineer</h3>
                    <p className="text-sm text-zinc-500">Notion · San Francisco</p>
                  </div>
                </div>
                <div className="mt-4 space-y-2">
                  <div className="h-2 rounded-full bg-zinc-100 dark:bg-zinc-800" />
                  <div className="h-2 w-5/6 rounded-full bg-zinc-100 dark:bg-zinc-800" />
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">Hybrid</span>
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300">Senior</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Logos / social proof */}
        <section className="border-y border-zinc-100 bg-zinc-50/50 py-12 dark:border-zinc-800 dark:bg-zinc-900/30">
          <div className="mx-auto max-w-7xl px-6 sm:px-8">
            <p className="mb-8 text-center text-xs font-semibold uppercase tracking-widest text-zinc-500">
              Roles aggregated from companies you know
            </p>
            <div className="grid grid-cols-2 items-center gap-x-12 gap-y-6 sm:grid-cols-3 md:grid-cols-6">
              {['Stripe', 'Vercel', 'Notion', 'Linear', 'Figma', 'Cloudflare'].map((co) => (
                <div key={co} className="flex items-center justify-center gap-2 text-zinc-400 dark:text-zinc-500">
                  <span className="text-sm font-bold tracking-tight">{co}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="mx-auto max-w-7xl px-6 py-24 sm:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">Features</p>
            <h2 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Everything you need to land the role.</h2>
            <p className="mt-4 text-lg text-zinc-600 dark:text-zinc-300">
              We focus on the boring essentials that make job hunting work — discovery, organization, and clarity.
            </p>
          </div>
          <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { icon: Zap, title: 'Swipe-to-Decide Feed', body: 'One focused card at a time. Pass or save with a single keystroke — never scroll through a sea of listings again.' },
              { icon: Target, title: 'AI Match Score', body: 'See how well each role fits your profile and resume. The math runs every time you open a card, so the numbers are always fresh.' },
              { icon: Heart, title: 'Pipeline at a Glance', body: 'Wishlist, applied, interview, offer. Your whole job search in one focused kanban, not a tangled spreadsheet.' },
              { icon: Brain, title: 'AI Cover Letters', body: 'Draft a tailored cover letter in seconds. You stay in control — every word is editable before you ever send it.' },
              { icon: Shield, title: 'You Apply, Always', body: 'No bots submitting applications. No silent tracking. Every application goes out with your fingerprints on it.' },
              { icon: TrendingUp, title: 'Communication Log', body: 'Log every email tied to an application. When the call comes, you\'ll remember the recruiter\'s name.' },
            ].map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                className="group relative overflow-hidden rounded-2xl border border-zinc-100 bg-white p-6 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-zinc-900/5 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-zinc-700"
              >
                <div className="absolute -right-12 -top-12 h-32 w-32 rounded-full bg-gradient-to-br from-indigo-500/10 to-violet-500/0 blur-2xl transition-all duration-500 group-hover:from-indigo-500/20" />
                <div className="relative">
                  <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/15 to-violet-500/15 text-indigo-600 dark:text-indigo-300">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-bold text-zinc-900 dark:text-white">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">{body}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="bg-zinc-50/50 py-24 dark:bg-zinc-900/30">
          <div className="mx-auto max-w-7xl px-6 sm:px-8">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-sm font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">How it works</p>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Three steps. One focused flow.</h2>
            </div>
            <div className="mt-16 grid gap-8 md:grid-cols-3">
              {[
                { step: '01', title: 'Set the stage', body: 'Tell us your title, location preferences, and salary range. We seed your discovery feed with roles that match.' },
                { step: '02', title: 'Swipe with intent', body: 'One card at a time. Save what excites you, pass on what doesn\'t. Your pipeline builds itself.' },
                { step: '03', title: 'Track the wins', body: 'When you\'re ready to apply, we keep the history — notes, status, communication — in one tidy place.' },
              ].map(({ step, title, body }) => (
                <div key={step} className="relative">
                  <div className="text-5xl font-extrabold tracking-tighter text-indigo-200 dark:text-indigo-900">{step}</div>
                  <h3 className="mt-2 text-lg font-bold">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Testimonials */}
        <section id="testimonials" className="mx-auto max-w-7xl px-6 py-24 sm:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">Stories</p>
            <h2 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Loved by people who actually job hunt.</h2>
          </div>
          <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { quote: 'JobSeek made the chaos of my search feel like a system. I had three offers in eight weeks.', name: 'Maya Chen', role: 'Frontend Engineer' },
              { quote: 'The swipe feed is genuinely addictive. I started looking forward to my morning review.', name: 'Jordan Park', role: 'Career switcher' },
              { quote: 'I love that nothing submits on my behalf. The pipeline view is exactly what I needed.', name: 'Priya Singh', role: 'Senior PM' },
            ].map(({ quote, name, role }) => (
              <div
                key={name}
                className="rounded-2xl border border-zinc-100 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950"
              >
                <div className="flex gap-0.5 text-amber-400">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star key={i} className="h-4 w-4 fill-current" />
                  ))}
                </div>
                <p className="mt-4 text-base leading-relaxed text-zinc-700 dark:text-zinc-200">&ldquo;{quote}&rdquo;</p>
                <div className="mt-6 flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-indigo-400 to-violet-500 text-sm font-bold text-white">
                    {name.split(' ').map((n) => n[0]).join('')}
                  </div>
                  <div>
                    <p className="text-sm font-bold">{name}</p>
                    <p className="text-xs text-zinc-500">{role}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="mx-auto max-w-7xl px-6 pb-24 sm:px-8">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-violet-600 to-rose-500 px-8 py-16 text-center shadow-2xl shadow-indigo-500/30 sm:px-16 sm:py-20">
            <div className="absolute -top-20 -right-20 h-60 w-60 rounded-full bg-white/10 blur-3xl" />
            <div className="absolute -bottom-20 -left-20 h-60 w-60 rounded-full bg-white/10 blur-3xl" />
            <div className="relative">
              <h2 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                Your next role is one swipe away.
              </h2>
              <p className="mx-auto mt-4 max-w-xl text-lg text-indigo-100">
                Free forever. Two-minute setup. Bring your resume, leave the chaos behind.
              </p>
              <Link
                href="/signup"
                className="mt-8 inline-flex h-12 items-center gap-2 rounded-xl bg-white px-6 text-sm font-bold text-indigo-700 shadow-lg transition-all hover:bg-zinc-50 active:scale-[0.98]"
              >
                Create your free account
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer className="border-t border-zinc-100 py-12 dark:border-zinc-800">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 sm:flex-row sm:px-8">
            <div className="flex items-center gap-2.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600">
                <Compass className="h-4 w-4 text-white" />
              </div>
              <span className="text-sm font-bold tracking-tight">JobSeek</span>
            </div>
            <p className="text-xs text-zinc-500">© {new Date().getFullYear()} JobSeek. Built for the long, honest job hunt.</p>
          </div>
        </footer>
      </main>
    </div>
  );
}

import { getClaims } from '@/lib/auth/claims';
import { redirect } from 'next/navigation';
import { SidebarNav } from '@/components/layout/sidebar';
import { getCurrentUserProfile } from '@/lib/supabase/profile';
import { getUserStats } from '@/lib/supabase/user-stats';
import { Home, Search, Bookmark, ClipboardList, Forward, User } from 'lucide-react';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const claims = await getClaims();
  if (!claims?.sub) redirect('/login');

  const [{ profile, email }, stats] = await Promise.all([
    getCurrentUserProfile(),
    getUserStats(),
  ]);

  const mobileNavItems = [
    { label: 'Discover', href: '/discover', icon: Home },
    { label: 'Search', href: '/search', icon: Search },
    { label: 'Saved', href: '/saved', icon: Bookmark },
    { label: 'Skipped', href: '/skipped', icon: Forward },
    { label: 'Apps', href: '/applications', icon: ClipboardList },
    { label: 'Profile', href: '/profile', icon: User },
  ];

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-zinc-50 via-white to-zinc-50 dark:from-zinc-950 dark:via-zinc-900 dark:to-zinc-950">
      <SidebarNav profile={profile} email={email} stats={stats} />
      <main className="min-h-screen lg:ml-64 lg:pl-12 lg:pr-12 pb-20 lg:pb-8">
        {/* Mobile header */}
        <div className="flex items-center justify-between px-6 py-4 lg:hidden">
          <a href="/discover" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/25">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-white"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
            </div>
            <span className="text-lg font-extrabold tracking-tight">JobSeek</span>
          </a>
          <div className="flex gap-3 text-xs font-medium text-zinc-500">
            <span className="rounded-full bg-zinc-100 px-2.5 py-1 dark:bg-zinc-800">Saved {stats.savedCount ?? 'Unavailable'}</span>
            <span className="rounded-full bg-zinc-100 px-2.5 py-1 dark:bg-zinc-800">Applied {stats.applicationCount ?? 'Unavailable'}</span>
          </div>
        </div>

        <div className="mx-auto w-full max-w-6xl px-6 py-6 sm:px-8 lg:px-10 lg:py-10">
          {children}
        </div>
      </main>

      {/* Mobile bottom navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 lg:hidden border-t border-zinc-100 bg-white/90 backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-950/90">
        <div className="flex items-center justify-around py-1">
          {mobileNavItems.map(({ label, href, icon: Icon }) => (
            <a
              key={href}
              href={href}
              className="group relative flex flex-col items-center gap-0.5 px-3 py-2 text-[10px] font-medium text-zinc-400 transition-colors hover:text-indigo-600 active:text-indigo-600 dark:text-zinc-500 dark:hover:text-indigo-400"
            >
              <Icon className="h-5 w-5" />
              <span>{label}</span>
              <span className="absolute -top-px left-1/2 h-0.5 w-0.5 rounded-full bg-indigo-600 opacity-0 transition-opacity group-hover:opacity-100" />
            </a>
          ))}
        </div>
      </nav>
    </div>
  );
}

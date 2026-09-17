import React from 'react';
import Link from 'next/link';
import { Search, Compass, Bookmark, ClipboardList, Forward } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { UserStats } from '@/lib/supabase/user-stats';
import type { UserProfile } from '@/lib/types';

function getDisplayName(profile: UserProfile, email: string | null): string {
  if (profile.fullName.trim().length > 0) return profile.fullName;
  if (email) {
    return email.split('@')[0].replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return 'Profile';
}

function getInitials(displayName: string): string {
  return displayName
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

function getHeadline(profile: UserProfile): string {
  if (profile.headline.trim().length > 0) return profile.headline;
  return 'Complete your profile';
}

interface SidebarNavProps {
  profile: UserProfile;
  email?: string | null;
  stats: UserStats;
}

export function SidebarNav({ profile, email, stats }: SidebarNavProps) {
  const links = [
    { label: 'Discover', href: '/discover', icon: Compass },
    { label: 'Search', href: '/search', icon: Search },
    { label: 'Saved', href: '/saved', icon: Bookmark, count: stats.savedCount },
    { label: 'Skipped', href: '/skipped', icon: Forward },
    { label: 'Applications', href: '/applications', icon: ClipboardList, count: stats.applicationCount },
  ];

  const displayName = getDisplayName(profile, email ?? null);
  const initials = getInitials(displayName);
  const headline = getHeadline(profile);

  return (
    <aside className="fixed left-0 top-0 z-40 hidden h-screen w-20 flex-col items-center border-r border-zinc-100 bg-white/60 backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-950/40 lg:flex lg:w-64 lg:px-6 lg:pt-8 lg:pb-6">
      {/* Logo */}
      <Link href="/discover" className="mb-8 flex items-center gap-4 px-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/25">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-white"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
        </div>
        <span className="hidden text-lg font-extrabold tracking-tight text-zinc-900 dark:text-white lg:block">JobSeek</span>
      </Link>

      {/* Nav links */}
      <nav className="flex flex-1 flex-col gap-1 w-full">
        {links.map(({ label, href, icon: Icon, count }) => (
          <Link
            key={href}
            href={href}
            className={cn(
              'group flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-all duration-200 relative overflow-hidden',
              'text-zinc-500 hover:text-indigo-600 hover:bg-indigo-50/50 dark:text-zinc-400 dark:hover:text-indigo-300 dark:hover:bg-indigo-950/40'
            )}
          >
            <span className="absolute left-0 top-0 h-full w-0.5 rounded-full bg-gradient-to-b from-indigo-400 to-violet-400 opacity-0 transition-opacity group-hover:opacity-100" />
            <Icon className="h-5 w-5" />
            <span className="hidden lg:inline">{label}</span>
            {count !== undefined && (
              <span className="ml-auto hidden text-xs lg:inline">{count ?? 'Unavailable'}</span>
            )}
          </Link>
        ))}
      </nav>

      {/* Profile link */}
      <Link
        href="/profile"
        className="group flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-zinc-500 transition-all hover:bg-zinc-50 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-white"
      >
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-tr from-zinc-800 to-zinc-900 text-[10px] font-bold text-white ring-2 ring-zinc-200 dark:ring-zinc-700 dark:from-zinc-200 dark:to-white dark:text-zinc-900">
          {initials}
        </div>
        <div className="hidden lg:inline">
          <p className="text-sm font-medium text-zinc-900 dark:text-white truncate">{displayName}</p>
          <p className="text-[10px] text-zinc-400 truncate">{headline}</p>
        </div>
      </Link>
    </aside>
  );
}

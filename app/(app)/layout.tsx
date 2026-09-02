import { SidebarNav } from '@/components/layout/sidebar';
import { mockJobActions, mockApplications } from '@/lib/mock';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  // Mock auth check — in production this would verify session cookie
  // For Phase 1A frontend, we simulate an authenticated session
  const savedCount = mockJobActions.filter((a) => a.action === 'saved').length;
  const appliedCount = mockApplications.length;

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-zinc-50 via-white to-zinc-50 dark:from-zinc-950 dark:via-zinc-900 dark:to-zinc-950">
      <SidebarNav />
      <main className="min-h-screen lg:ml-64 lg:pl-0">
        <div className="mx-auto max-w-7xl px-6 py-8 sm:px-8">
          {/* Mobile header */}
          <div className="flex items-center justify-between lg:hidden">
            <a href="/discover" className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/25">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-white"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
              </div>
              <span className="text-lg font-extrabold tracking-tight">JobSeek</span>
            </a>
            <div className="flex gap-3 text-xs font-medium text-zinc-500">
              <span className="rounded-full bg-zinc-100 px-2.5 py-1 dark:bg-zinc-800">Saved {savedCount}</span>
              <span className="rounded-full bg-zinc-100 px-2.5 py-1 dark:bg-zinc-800">Applied {appliedCount}</span>
            </div>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}

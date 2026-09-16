import { cn } from '@/lib/utils';

// Local only: private employer names never become image-service requests.
export function CompanyAvatar({ company, className }: { company: string; className?: string }) {
  const initials = company.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0] ?? '').join('').toUpperCase() || '?';
  return <span aria-hidden="true" className={cn('inline-flex shrink-0 items-center justify-center bg-indigo-50 font-bold text-indigo-600 dark:bg-indigo-950 dark:text-indigo-300', className)}>{initials}</span>;
}

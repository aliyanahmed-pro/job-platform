import { cn } from '@/lib/utils';

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'default' | 'outline' | 'solid' | 'remote' | 'hybrid' | 'onsite' | 'full_time' | 'part_time' | 'contract' | 'internship';
  className?: string;
  size?: 'sm' | 'md';
}

export function Badge({ children, variant = 'default', className, size = 'md' }: BadgeProps) {
  const base = 'inline-flex items-center rounded-full font-medium tracking-tight transition-colors';
  const sizes = size === 'sm' ? 'text-[10px] px-2 py-0.5 leading-none' : 'text-xs px-2.5 py-1 leading-none';
  const styles: Record<string, string> = {
    default: 'bg-zinc-900 text-white hover:bg-zinc-800 dark:bg-white dark:text-zinc-950 dark:hover:bg-zinc-100',
    outline: 'border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-900',
    solid: 'bg-indigo-600 text-white hover:bg-indigo-700',
    remote: 'bg-teal-50 text-teal-700 border border-teal-100 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-900',
    hybrid: 'bg-amber-50 text-amber-700 border border-amber-100 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
    onsite: 'bg-rose-50 text-rose-700 border border-rose-100 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900',
    full_time: 'bg-indigo-50 text-indigo-700 border border-indigo-100 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-900',
    part_time: 'bg-violet-50 text-violet-700 border border-violet-100 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-900',
    contract: 'bg-orange-50 text-orange-700 border border-orange-100 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-900',
    internship: 'bg-emerald-50 text-emerald-700 border border-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
  };
  return (
    <span className={cn(base, sizes, styles[variant] || styles.default, className)}>{children}</span>
  );
}

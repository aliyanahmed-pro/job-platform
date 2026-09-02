import { cn } from '@/lib/utils';
import React from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'glass' | 'outline' | 'elevated';
  hover?: boolean;
}

export function Card({ className, variant = 'default', hover, children, ...props }: CardProps) {
  const base = 'rounded-2xl overflow-hidden';
  const variants: Record<string, string> = {
    default: 'bg-white dark:bg-zinc-950 border border-zinc-100 dark:border-zinc-800 shadow-sm',
    glass: 'bg-white/70 dark:bg-zinc-900/50 backdrop-blur-md border border-white/20 dark:border-white/10 shadow-lg shadow-black/[0.02]',
    outline: 'bg-transparent border border-zinc-200 dark:border-zinc-700',
    elevated: 'bg-white dark:bg-zinc-950 border border-zinc-100 dark:border-zinc-800 shadow-xl shadow-black/[0.05]',
  };
  return (
    <div
      className={cn(base, variants[variant] || variants.default, hover && 'hover:shadow-md hover:-translate-y-0.5 transition-all duration-300', className)}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-5 sm:p-6', className)} {...props} />;
}

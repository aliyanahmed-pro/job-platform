import React from 'react';
import { cn } from '@/lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  iconLeft?: React.ReactNode;
  iconRight?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, iconLeft, iconRight, ...props }, ref) => (
    <div className="flex flex-col gap-1.5 w-full">
      {label && (
        <label htmlFor={props.id} className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 tracking-tight">
          {label}
        </label>
      )}
      <div className="relative">
        {iconLeft && <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400">{iconLeft}</span>}
        <input
          ref={ref}
          id={props.id}
          className={cn(
            'w-full rounded-xl border bg-white px-4 py-2.5 text-sm text-zinc-900 shadow-sm transition-all duration-200 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-indigo-400/50 focus:border-indigo-400 dark:bg-zinc-950 dark:text-white dark:border-zinc-700 dark:focus:border-indigo-400 dark:focus:ring-indigo-400/30',
            iconLeft && 'pl-10',
            iconRight && 'pr-10',
            error && 'border-rose-300 focus:border-rose-400 focus:ring-rose-400/50 dark:border-rose-700 dark:focus:border-rose-500',
            className
          )}
          {...props}
        />
        {iconRight && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400">{iconRight}</span>}
      </div>
      {error && <span className="text-xs text-rose-500 font-medium">{error}</span>}
    </div>
  )
);
Input.displayName = 'Input';

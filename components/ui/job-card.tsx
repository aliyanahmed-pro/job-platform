import { CompanyAvatar } from './company-avatar';
import { cn } from '@/lib/utils';
import { Badge } from './badge';
import { Card, CardContent } from './card';
import type { JobType, WorkMode } from '@/lib/types';

interface JobCardProps {
  id: string;
  title: string;
  company: string;
  companyLogo?: string;
  location: string;
  salaryMin?: number;
  salaryMax?: number;
  jobType: JobType | null;
  experienceLevel: string | null;
  workMode: WorkMode | null;
  description: string;
  postedAt: string | null;
  personalizedMatchScore?: number | null;
  saved?: boolean;
  className?: string;
  compact?: boolean;
  onPass?: (id: string) => void;
  onSave?: (id: string) => void;
}

export function JobCard({
  id,
  title,
  company,
  location,
  salaryMin,
  salaryMax,
  jobType,
  experienceLevel,
  workMode,
  description,
  postedAt,
  personalizedMatchScore,
  saved,
  compact = false,
  onPass,
  onSave,
  className,
}: JobCardProps) {
  const postedDate = postedAt ? new Date(postedAt) : null;
  const formatSalary = () => {
    if (salaryMin == null && salaryMax == null) return 'Not disclosed';
    const min = salaryMin != null ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(salaryMin) : '';
    const max = salaryMax != null ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(salaryMax) : '';
    return min && max ? `${min} – ${max}` : min || max || 'Not disclosed';
  };

  return (
    <Card variant="elevated" hover={false} className={cn('group relative', className)}>
      <CardContent className="flex flex-col gap-4">
        {/* Header */}
        <div className="flex items-start gap-4">
          <CompanyAvatar company={company} className="h-12 w-12 rounded-xl object-cover shadow-sm ring-1 ring-zinc-100 dark:ring-zinc-800 flex-shrink-0 bg-zinc-50" />
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-bold text-zinc-900 dark:text-white leading-snug tracking-tight">{title}</h3>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 font-medium">{company}</p>
          </div>
          {typeof personalizedMatchScore === 'number' && Number.isInteger(personalizedMatchScore)
            && personalizedMatchScore >= 0 && personalizedMatchScore <= 100 && (
            <div className="flex-shrink-0 text-right">
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                {personalizedMatchScore}/100
              </span>
              <span className="block text-[10px] text-zinc-400 dark:text-zinc-500 font-medium">Keyword match</span>
            </div>
          )}
        </div>

        {/* Badges */}
        <div className="flex flex-wrap gap-2">
          <Badge variant={workMode ?? 'outline'} size="sm">{workMode?.replace('_', ' ') ?? 'Work mode unknown'}</Badge>
          <Badge variant={jobType ?? 'outline'} size="sm">{jobType?.replace('_', ' ') ?? 'Job type unknown'}</Badge>
          <Badge variant="outline" size="sm">{experienceLevel ?? 'Experience unknown'}</Badge>
        </div>

        {/* Details */}
        <div className="space-y-2">
          <div className="flex items-center gap-4 text-xs text-zinc-500 dark:text-zinc-400 font-medium">
            <span>{location}</span>
            <span className="text-zinc-300 dark:text-zinc-600">|</span>
            <span>{formatSalary()}</span>
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed line-clamp-3">
            {description}
          </p>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between pt-1">
          <span className="text-[11px] text-zinc-400 dark:text-zinc-500">{postedDate && !Number.isNaN(postedDate.getTime()) ? `Posted ${postedDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}` : 'Posted date unknown'}</span>
          <div className="flex items-center gap-2">
            {onPass && (
              <button
                onClick={() => onPass(id)}
                className="h-8 w-8 rounded-full border border-zinc-200 bg-white text-zinc-400 hover:text-rose-500 hover:border-rose-200 hover:bg-rose-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-500 dark:hover:text-rose-400 dark:hover:border-rose-700 transition-all"
                aria-label="Pass"
                title="Pass"
              >
                ✕
              </button>
            )}
            {onSave && (
              <button
                onClick={() => onSave(id)}
                className={cn(
                  'h-8 w-8 rounded-full flex items-center justify-center text-xs transition-all',
                  saved
                    ? 'bg-amber-50 text-amber-500 border border-amber-200 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300'
                    : 'border border-zinc-200 bg-white text-zinc-400 hover:text-amber-500 hover:border-amber-200 hover:bg-amber-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-500 dark:hover:text-amber-400 dark:hover:border-amber-700'
                )}
                aria-label="Save"
                title="Save"
              >
                ★
              </button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

import { Badge } from './badge';

export function PersonalizedMatchBadge({ score }: { score?: number | null }) {
  if (typeof score !== 'number' || !Number.isInteger(score) || score < 0 || score > 100) return null;
  return <Badge size="sm">{score}/100 Keyword match</Badge>;
}

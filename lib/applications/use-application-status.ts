'use client';

import { useOptimistic, useRef, useState, useTransition } from 'react';
import { updateApplicationStatus } from '@/lib/actions/applications';
import { isApplicationStatus } from '@/lib/applications/validation';
import type { Application, ApplicationStatus } from '@/lib/types';

const NO_MOVES: ReadonlyMap<string, ApplicationStatus> = new Map();
type Move = { id: string; status: ApplicationStatus | null };

export function useApplicationStatus(serverApplications: Application[]) {
  // React drops these temporary overrides when the Action finishes. The shared
  // server action revalidates /applications and delivers authoritative props.
  const [overrides, setOverride] = useOptimistic(NO_MOVES, (current, move: Move) => {
    const next = new Map(current);
    if (move.status === null) next.delete(move.id);
    else next.set(move.id, move.status);
    return next;
  });
  const inFlight = useRef(new Set<string>());
  const [, startTransition] = useTransition();
  const [updateError, setUpdateError] = useState<string | null>(null);

  const moveApplication = (id: string, status: string) => {
    const application = serverApplications.find(item => item.id === id);
    if (!application || !isApplicationStatus(status) || application.status === status
      || inFlight.current.has(id) || overrides.has(id)) return;
    inFlight.current.add(id);
    setUpdateError(null);
    startTransition(async () => {
      setOverride({ id, status });
      try {
        const result = await updateApplicationStatus(id, status);
        if (result.error || !result.success) {
          // Remove just this move even while another card's Action is pending.
          startTransition(() => setOverride({ id, status: null }));
          setUpdateError('Unable to move application. Please try again.');
        }
      } catch {
        startTransition(() => setOverride({ id, status: null }));
        setUpdateError('Unable to move application. Please try again.');
      } finally {
        inFlight.current.delete(id);
      }
    });
  };

  return {
    applications: serverApplications.map(application => overrides.has(application.id)
      ? { ...application, status: overrides.get(application.id)! } : application),
    pendingIds: new Set(overrides.keys()),
    updateError,
    moveApplication,
  };
}

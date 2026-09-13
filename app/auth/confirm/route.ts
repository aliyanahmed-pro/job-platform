import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

function confirmationDestination(next: string | null, origin: string): URL {
  const fallback = new URL('/discover', origin);
  // Reject absolute/network-path URLs and URL-parser normalization tricks.
  if (!next || !next.startsWith('/') || next.startsWith('//') || /[\\\u0000-\u0020\u007f]/.test(next)) {
    return fallback;
  }

  try {
    const destination = new URL(next, origin);
    return destination.origin === origin ? destination : fallback;
  } catch {
    return fallback;
  }
}

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const tokenHash = requestUrl.searchParams.get('token_hash');
  const type = requestUrl.searchParams.get('type') ?? 'signup';
  const destination = confirmationDestination(requestUrl.searchParams.get('next'), requestUrl.origin);

  if (tokenHash) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({
      type: type as 'email' | 'invite' | 'signup' | 'email_change' | 'recovery' | 'magiclink',
      token_hash: tokenHash,
    });

    if (!error) {
      return NextResponse.redirect(destination);
    }
  }

  return NextResponse.redirect(new URL('/login?error=confirmation_failed', requestUrl.origin));
}

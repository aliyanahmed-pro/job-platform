import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { cookies } from 'next/headers';

export async function proxy(request: NextRequest) {
  const supabaseResponse = NextResponse.next({ request });

  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // setAll called from Server Component; ignore
          }
        },
      },
    },
  );

  const { data, error } = await supabase.auth.getClaims();
  const claims = !error ? data?.claims ?? null : null;
  const isAuthenticated = !!claims;

  const path = request.nextUrl.pathname;
  const publicRoutes = ['/login', '/signup', '/', '/auth/confirm'];
  const protectedRoutes = ['/discover', '/search', '/saved', '/skipped', '/applications', '/profile'];

  const isPublicRoute = publicRoutes.some((r) => path === r || path.startsWith('/auth/'));
  const isProtectedRoute = protectedRoutes.some((r) => path === r || path.startsWith(r + '/'));

  // Authenticated user visiting auth pages -> redirect to /discover
  if (isAuthenticated && isPublicRoute && !path.startsWith('/auth/')) {
    return NextResponse.redirect(new URL('/discover', request.url));
  }

  // Unauthenticated user visiting protected routes -> redirect to /login
  if (!isAuthenticated && isProtectedRoute) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|public|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};

import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function proxy(request: NextRequest) {
  const refreshedCookies = new Map<string, { name: string; value: string; options: CookieOptions }>();
  const refreshHeaders = new Headers();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value, options }) => {
            // Forward refreshed tokens to downstream Server Components too.
            request.cookies.set(name, value);
            refreshedCookies.set(name, { name, value, options });
          });
          Object.entries(headers).forEach(([name, value]) => {
            refreshHeaders.set(name, value);
          });
        },
      },
    },
  );

  const { data, error } = await supabase.auth.getClaims();
  const claims = !error ? data?.claims ?? null : null;
  const isAuthenticated = !!claims;

  const path = request.nextUrl.pathname;
  const publicRoutes = ['/login', '/signup', '/', '/auth/confirm'];
  const protectedRoutes = ['/discover', '/search', '/saved', '/skipped', '/applications', '/profile', '/jobs'];

  const isPublicRoute = publicRoutes.some((r) => path === r || path.startsWith('/auth/'));
  const isProtectedRoute = protectedRoutes.some((r) => path === r || path.startsWith(r + '/'));

  let response: NextResponse;
  // Preserve the existing logged-in landing/login/signup redirects.
  if (isAuthenticated && isPublicRoute && !path.startsWith('/auth/')) {
    response = NextResponse.redirect(new URL('/discover', request.url));
  } else if (!isAuthenticated && isProtectedRoute) {
    response = NextResponse.redirect(new URL('/login', request.url));
  } else {
    response = NextResponse.next({ request });
  }

  // Apply every cookie chunk (including deletions) to the actual response.
  refreshedCookies.forEach(({ name, value, options }) => {
    response.cookies.set(name, value, options);
  });
  refreshHeaders.forEach((value, name) => response.headers.set(name, value));
  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|public|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};

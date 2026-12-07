import { NextResponse, type NextRequest } from 'next/server';

/**
 * Host-based routing for the simulator subdomain.
 *
 *   simulator.brightsidefinance.org/          → serves /simulator (rewrite)
 *   simulator.brightsidefinance.org/simulator → redirect to /
 *   simulator.brightsidefinance.org/<other>   → redirect to www.brightsidefinance.org/<other>
 *   www.brightsidefinance.org/simulator       → redirect to the subdomain
 *
 * Only hosts on brightsidefinance.org are touched, so localhost and Vercel
 * preview URLs keep serving /simulator directly.
 */
const ROOT_DOMAIN = 'brightsidefinance.org';
const SIMULATOR_HOST = `simulator.${ROOT_DOMAIN}`;
const MAIN_HOST = `www.${ROOT_DOMAIN}`;

export function proxy(request: NextRequest) {
  const host = (request.headers.get('host') ?? '').split(':')[0].toLowerCase();
  const { pathname, search } = request.nextUrl;

  if (host === SIMULATOR_HOST) {
    if (pathname === '/') {
      const url = request.nextUrl.clone();
      url.pathname = '/simulator';
      return NextResponse.rewrite(url);
    }
    if (pathname === '/simulator' || pathname === '/simulator/') {
      return NextResponse.redirect(new URL(`/${search}`, `https://${SIMULATOR_HOST}`), 308);
    }
    return NextResponse.redirect(new URL(`${pathname}${search}`, `https://${MAIN_HOST}`), 307);
  }

  if ((host === MAIN_HOST || host === ROOT_DOMAIN) && (pathname === '/simulator' || pathname.startsWith('/simulator/'))) {
    return NextResponse.redirect(new URL(`/${search}`, `https://${SIMULATOR_HOST}`), 308);
  }

  return NextResponse.next();
}

export const config = {
  // Skip Next internals and static files (anything with an extension, e.g. /logo.png).
  matcher: ['/((?!_next/|api/|favicon\\.ico|.*\\.[a-zA-Z0-9]+$).*)'],
};

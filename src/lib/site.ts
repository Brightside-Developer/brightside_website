'use client';

import { useEffect, useState } from 'react';

/**
 * Canonical URLs for the main site and the simulator subdomain.
 *
 * In production the simulator lives at simulator.brightsidefinance.org
 * (served from the same Next.js app; see src/proxy.ts). In development
 * everything stays on localhost, so links fall back to relative paths.
 * Both values can be overridden with NEXT_PUBLIC_SITE_URL /
 * NEXT_PUBLIC_SIMULATOR_URL (e.g. for a staging domain).
 */
const isProd = process.env.NODE_ENV === 'production';

export const ROOT_DOMAIN = 'brightsidefinance.org';

export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? (isProd ? `https://www.${ROOT_DOMAIN}` : '');

export const SIMULATOR_URL =
  process.env.NEXT_PUBLIC_SIMULATOR_URL ?? (isProd ? `https://simulator.${ROOT_DOMAIN}` : '/simulator');

/** Sign-in link that returns to the simulator afterwards. */
export const SIMULATOR_AUTH_URL = `${SITE_URL}/auth?next=simulator`;

/** Where to send the user after sign-in, given the ?next= value. */
export function postAuthDestination(next: string | null): string {
  return next === 'simulator' ? SIMULATOR_URL : '/';
}

export function isSimulatorHost(hostname: string): boolean {
  return hostname.startsWith('simulator.');
}

/**
 * Returns a function that maps an internal path to the right href for the
 * current host. On the simulator subdomain, main-site paths become absolute
 * links back to the main site; everywhere else they stay relative.
 * Host detection runs after mount so server and client markup match.
 */
export function useSiteHref() {
  const [onSimulatorHost, setOnSimulatorHost] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOnSimulatorHost(isSimulatorHost(window.location.hostname));
  }, []);
  return (path: string) => {
    if (path === '/simulator') return SIMULATOR_URL;
    if (!onSimulatorHost) return path;
    // Signing in from the simulator should land back on the simulator.
    return path === '/auth' ? SIMULATOR_AUTH_URL : `${SITE_URL}${path}`;
  };
}

export const MIN_PASSWORD = 8;

/** Why a password cannot be used, or null. The login service cannot store more than 72 bytes. */
export function passwordProblem(password: unknown): string | null {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (new TextEncoder().encode(password).length > 72) return 'Use a shorter password (72 characters at most).';
  return null;
}

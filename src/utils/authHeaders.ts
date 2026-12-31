import { auth } from '../services/firebase';

/**
 * Returns JSON headers augmented with the current Firebase ID token when signed in.
 */
export async function getAuthHeaders(
  extra: Record<string, string> = {}
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extra,
  };
  try {
    const token = await auth.currentUser?.getIdToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Caller/server will handle missing auth token cleanly (401).
  }
  return headers;
}

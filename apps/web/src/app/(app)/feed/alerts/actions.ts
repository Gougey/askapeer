'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { API_ORIGIN } from '@/lib/api';
import { getAccessToken } from '@/lib/session';

/**
 * Turn weekly alerts on for a Research search. The API is idempotent, and refuses a sixth
 * search with a sentence that is shown to the member as it is.
 */
export async function addAlertAction(
  q: string | undefined,
  evidence: string | undefined,
): Promise<{ alertId: string | null; error?: string; limit?: boolean }> {
  const token = await getAccessToken();
  if (!token) redirect('/');
  const res = await fetch(`${API_ORIGIN}/v1/research-feed/alerts`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: q || undefined, evidence: evidence || undefined }),
    cache: 'no-store',
  });
  if (res.status === 409) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    return { alertId: null, limit: true, error: body?.message };
  }
  if (!res.ok) return { alertId: null, error: 'Could not turn on alerts. Please try again.' };
  const { id } = (await res.json()) as { id: string };
  revalidatePath('/settings/notifications');
  return { alertId: id };
}

/** Turn a search's alerts off. Used by the toggle and by the list in Settings. */
export async function removeAlertAction(id: string): Promise<{ ok: boolean }> {
  const token = await getAccessToken();
  if (!token) redirect('/');
  const res = await fetch(`${API_ORIGIN}/v1/research-feed/alerts/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  revalidatePath('/settings/notifications');
  return { ok: res.ok };
}

/** The Settings list's form-friendly version. */
export async function removeAlertFormAction(id: string): Promise<void> {
  await removeAlertAction(id);
}

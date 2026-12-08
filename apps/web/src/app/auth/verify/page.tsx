import { getTranslations } from 'next-intl/server';
import { redirect } from 'next/navigation';
import { BrandLockup } from '@/components/Brand';
import { verifyLinkAction } from '@/app/actions';

/**
 * The emailed sign-in link lands here, and nothing is used up until the member presses the
 * button.
 *
 * This used to be a GET route handler that signed in on arrival. Microsoft 365 (Safe Links /
 * Defender) opens every link in an incoming email to scan it, seconds after delivery — so the
 * scanner signed in, the link was spent, and the six-digit code in the same email was spent
 * with it. The member then typed a fresh, correct code and was told it was not valid. Seen on
 * live, December 2026: four codes in a row, each used 15–32 seconds after sending, none by
 * the member. Scanners fetch; they do not submit forms. So: a GET must be safe to call without
 * the member asking (the same rule as sign-out in actions.ts).
 */
export default async function VerifyLinkPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  if (!token) redirect('/');
  const t = await getTranslations('auth');

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-6 py-12">
      <header className="flex flex-col items-center gap-3 text-center">
        <BrandLockup className="h-24 w-auto" />
      </header>
      <section className="space-y-3 rounded-2xl p-5 shadow-sm" style={{ background: 'var(--color-surface)' }}>
        <h2 className="text-sm font-medium">{t('signInTitle')}</h2>
        <p className="text-sm" style={{ color: 'var(--color-muted)' }}>{t('confirmLinkBody')}</p>
        <form action={verifyLinkAction}>
          <input type="hidden" name="token" value={token} />
          <button
            type="submit"
            className="w-full rounded-lg px-3 py-2 text-sm font-medium text-white"
            style={{ background: 'var(--color-accent)' }}
          >
            {t('confirmLinkButton')}
          </button>
        </form>
      </section>
    </main>
  );
}

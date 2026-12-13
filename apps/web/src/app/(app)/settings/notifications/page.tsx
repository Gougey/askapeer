import { getTranslations } from 'next-intl/server';
import { fetchNotificationPreferences } from '@/lib/notifications';
import { fetchSavedSearches } from '@/lib/research-feed';
import { SavedSearches } from './SavedSearches';
import { pushSubscribed } from '@/lib/push-cookie';
import { requireAccessToken } from '@/lib/session';
import { PreferenceRow } from './PreferenceRow';
import { PushDevice } from './PushDevice';

/**
 * F4 — notification preferences: type × channel (EPIC-G §6.1, §8).
 *
 * Only the types that can actually arrive are listed. `mention` exists in the data model but
 * waits on EPIC-C's parser; a toggle for a notification that cannot be sent is worse than no
 * toggle, so the API doesn't offer it and neither does this. The weekly digest is the
 * saved-search alert (December 2026), and its searches are listed under the switches.
 */
export default async function NotificationSettingsPage() {
  const token = await requireAccessToken();
  const [t, { preferences, pushKey }, subscribed, saved] = await Promise.all([
    getTranslations('settings.notifications'),
    fetchNotificationPreferences(token),
    pushSubscribed(token),
    fetchSavedSearches(token),
  ]);
  const pushAvailable = Boolean(pushKey);

  const channelLabels = {
    inApp: t('channels.inApp'),
    email: t('channels.email'),
    push: t('channels.push'),
  };

  return (
    <main className="flex flex-col" style={{ gap: 'var(--space-4)', padding: 'var(--space-4)' }}>
      {/* The app bar's back control replaces the inline link this used to carry. */}
      <div className="flex flex-col" style={{ gap: 'var(--space-1)' }}>
        <h1 className="text-xl font-semibold">{t('heading')}</h1>
      </div>

      {pushKey && (
        <section
          className="border"
          style={{
            background: 'var(--color-surface)',
            borderColor: 'var(--color-border)',
            borderRadius: 'var(--radius)',
            padding: 'var(--space-4)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <PushDevice pushKey={pushKey} subscribed={subscribed} />
        </section>
      )}

      <div
        className="border"
        style={{
          background: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          borderRadius: 'var(--radius)',
          padding: 'var(--space-4)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <table className="w-full">
          <thead>
            <tr>
              <td />
              {(['inApp', 'email', 'push'] as const).map((channel) => (
                <th
                  key={channel}
                  scope="col"
                  className="pb-2 text-center text-xs font-bold uppercase tracking-wide"
                  style={{
                    color: channel === 'push' && !pushAvailable ? 'var(--color-faint)' : 'var(--color-muted)',
                  }}
                >
                  {channelLabels[channel]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {preferences.map((preference) => (
              <PreferenceRow
                key={preference.type}
                preference={preference}
                label={t(`types.${preference.type}`)}
                channelLabels={channelLabels}
                pushAvailable={pushAvailable}
              />
            ))}
          </tbody>
        </table>
      </div>

      <section
        id="alerts"
        className="border"
        style={{
          background: 'var(--color-surface)',
          borderColor: 'var(--color-border)',
          borderRadius: 'var(--radius)',
          padding: 'var(--space-4)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <SavedSearches searches={saved.searches} max={saved.max} />
      </section>

      <ul className="flex flex-col" style={{ gap: 'var(--space-2)' }}>
        {/* Each note explains a control that is deliberately not operable, so the screen
            never looks broken to someone wondering why a switch won't move. */}
        <li className="text-xs" style={{ color: 'var(--color-muted)' }}>
          {t('notes.accountEmailLocked')}
        </li>
        {/* "Email notifications aren't being sent yet" used to sit here, unconditionally. It
            stopped being true when Postmark went live in August, and would have told every
            pilot colleague their email settings did nothing. */}
        <li className="text-xs" style={{ color: 'var(--color-muted)' }}>
          {t(pushAvailable ? 'notes.pushWhere' : 'notes.pushComingSoon')}
        </li>
      </ul>
    </main>
  );
}

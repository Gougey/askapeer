import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, desc, eq, inArray } from 'drizzle-orm';
import webPush, { WebPushError } from 'web-push';
import { DRIZZLE, type Database } from '../../db/db.module';
import { handles, pushSubscriptions } from '../../db/schema';
import type { NotificationPayload } from '../notification-payloads';
import { isPushEndpoint, pushMessage, type PushMessage } from './push-policy';

/** More phones than anyone has; past it the oldest goes. */
const MAX_DEVICES = 10;
/** How long the push service holds a message for a phone that is off. */
const TTL_SECONDS = 24 * 60 * 60;

/**
 * Push delivery (EPIC-G §6.2): Web Push, straight to Apple's or Google's push service, with no
 * third party in between. The message is encrypted for the one phone it is going to.
 *
 * Available only where `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` are set. ⚠️ Every phone's
 * subscription is tied to that key pair, so replacing it silently disconnects all of them until
 * each member switches push on again.
 */
@Injectable()
export class PushService {
  private readonly log = new Logger(PushService.name);
  readonly publicKey: string | null;

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    config: ConfigService,
  ) {
    const publicKey = config.get<string>('VAPID_PUBLIC_KEY');
    const privateKey = config.get<string>('VAPID_PRIVATE_KEY');
    this.publicKey = publicKey && privateKey ? publicKey : null;
    if (publicKey && privateKey) {
      // Who the push services should contact about misuse. Our address, not a person's.
      const origin = config.get<string>('WEB_ORIGIN') ?? '';
      const subject = origin.startsWith('https:') ? origin : 'https://askapeer.co.uk';
      webPush.setVapidDetails(subject, publicKey, privateKey);
    }
  }

  async subscribe(
    handleId: string,
    sub: { endpoint: string; p256dh: string; auth: string },
  ): Promise<{ id: string }> {
    if (!this.publicKey) throw new BadRequestException('Push notifications are not available.');
    if (!isPushEndpoint(sub.endpoint)) {
      throw new BadRequestException('That is not a push service we know.');
    }
    // On conflict the phone changes hands: it belongs to whoever is signed in on it now.
    const [row] = await this.db
      .insert(pushSubscriptions)
      .values({ handleId, ...sub })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: { handleId, p256dh: sub.p256dh, auth: sub.auth, createdAt: new Date() },
      })
      .returning({ id: pushSubscriptions.id });

    const extra = await this.db
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.handleId, handleId))
      .orderBy(desc(pushSubscriptions.createdAt))
      .offset(MAX_DEVICES);
    if (extra.length > 0) {
      await this.db.delete(pushSubscriptions).where(
        inArray(
          pushSubscriptions.id,
          extra.map((r) => r.id),
        ),
      );
    }
    return row;
  }

  async unsubscribe(handleId: string, id: string): Promise<void> {
    await this.db
      .delete(pushSubscriptions)
      .where(and(eq(pushSubscriptions.id, id), eq(pushSubscriptions.handleId, handleId)));
  }

  async isSubscribed(handleId: string, id: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(and(eq(pushSubscriptions.id, id), eq(pushSubscriptions.handleId, handleId)));
    return row !== undefined;
  }

  async hasDevices(handleId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.handleId, handleId))
      .limit(1);
    return row !== undefined;
  }

  deliver(handleId: string, type: string, payload: NotificationPayload): Promise<number> {
    return this.send(handleId, pushMessage(type, payload));
  }

  /** The Settings screen's "Send a test", to the one phone it was pressed on. */
  test(handleId: string, id: string): Promise<number> {
    return this.send(
      handleId,
      { title: 'AskaPeer', body: 'Push notifications are working', url: '/activity', tag: 'test' },
      id,
    );
  }

  /**
   * ⚠️ **Not retried.** One job covers all of a member's phones, so a retry after one of them
   * failed would notify the others a second time. A missed push is in the inbox anyway.
   */
  private async send(handleId: string, message: PushMessage, onlyId?: string): Promise<number> {
    if (!this.publicKey) return 0;
    const subs = await this.db
      .select({
        id: pushSubscriptions.id,
        endpoint: pushSubscriptions.endpoint,
        p256dh: pushSubscriptions.p256dh,
        auth: pushSubscriptions.auth,
      })
      .from(pushSubscriptions)
      // A suspended or expelled member hears nothing more from the community.
      .innerJoin(handles, eq(handles.id, pushSubscriptions.handleId))
      .where(
        and(
          eq(pushSubscriptions.handleId, handleId),
          eq(handles.status, 'active'),
          onlyId ? eq(pushSubscriptions.id, onlyId) : undefined,
        ),
      );

    const results = await Promise.all(
      subs.map(async (sub) => {
        try {
          await webPush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            JSON.stringify(message),
            { TTL: TTL_SECONDS, timeout: 10_000 },
          );
          return true;
        } catch (err) {
          const status = err instanceof WebPushError ? err.statusCode : undefined;
          // Gone: the app was deleted or the permission withdrawn.
          if (status === 404 || status === 410) {
            await this.db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, sub.id));
          } else {
            // The host only. The full endpoint would let anyone reading the log find the phone.
            this.log.warn(
              `push to ${new URL(sub.endpoint).hostname} failed: ${status ?? (err as Error).message}`,
            );
          }
          return false;
        }
      }),
    );
    return results.filter(Boolean).length;
  }
}

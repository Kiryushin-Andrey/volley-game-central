import { sendTelegramNotification } from './telegramService';
import { sendSms } from './smsService';

export type NotifyChannel = 'telegram' | 'sms' | 'none';

export interface NotifiableUser {
  telegramId?: string | null;
  phoneNumber?: string | null;
  displayName?: string | null;
}

// Replace <a href="URL">text</a> with "text (URL)" for SMS
function replaceAnchorsWithUrls(html: string): string {
  return html.replace(/<a\s+href="([^"]+)"[^>]*>(.*?)<\/a>/gi, (_m, url) => url);
}

// Strip remaining HTML tags for SMS
function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, '');
}

function htmlToSms(message: string): string {
  // First convert anchors to readable text with URLs, then strip other tags
  const withUrls = replaceAnchorsWithUrls(message);
  const noHtml = stripHtml(withUrls);
  // Collapse excessive whitespace
  return noHtml.replace(/\s+/g, ' ').trim();
}

/**
 * Notify a user via Telegram when possible, otherwise via SMS if phone number is present.
 * Use 'fallback' to also try SMS after a failed Telegram delivery.
 * Returns the channel used.
 */
export async function notifyUser(
  user: NotifiableUser,
  message: string,
  gameId?: number,
  allowSms?: boolean | 'fallback'
): Promise<NotifyChannel> {
  try {
    if (user.telegramId) {
      const sent = await sendTelegramNotification(user.telegramId, message, gameId);
      if (sent) return 'telegram';
      if (allowSms !== 'fallback') return 'none';
    }
    const smsAllowed = allowSms !== false; // default: true
    if (smsAllowed && user.phoneNumber) {
      const sms = htmlToSms(message);
      await sendSms(user.phoneNumber, sms);
      return 'sms';
    }
    if (!user.telegramId && !user.phoneNumber) {
      console.warn('notifyUser: no telegramId or phoneNumber for user', user.displayName ?? 'unknown');
    }
    return 'none';
  } catch (err) {
    console.error('notifyUser failed:', err);
    return 'none';
  }
}

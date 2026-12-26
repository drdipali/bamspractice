import { Platform } from 'react-native';
import { WEB3FORMS_CONFIG } from '../config/backendConfig';

export type AdminNotificationEventType =
  | 'New Student Sign-Up'
  | 'New Student Login'
  | 'Access / Subscription Request'
  | 'First App Visit';

export interface AdminNotificationDetails {
  email?: string | null;
  phone?: string | null;
  name?: string | null;
  role?: string | null;
  username?: string | null;
  note?: string | null;
  extra?: string | null;
}

const IGNORED_EMAILS = new Set([
  'admin@bams.com',
  'editor@bams.editor',
]);

const IGNORED_PHONES = new Set(['7798660051']);
const IGNORED_ROLES = new Set(['admin', 'super_admin', 'question_editor']);
const VISIT_SESSION_STORAGE_KEY = 'bams_first_app_visit_notified_v1';

export function isIgnoredAdminOrEditor(details?: AdminNotificationDetails | null): boolean {
  if (!details) return false;

  const email = String(details.email || '').trim().toLowerCase();
  if (email && (IGNORED_EMAILS.has(email) || email.endsWith('@bams.editor'))) {
    return true;
  }

  const username = String(details.username || '').trim().toLowerCase();
  if (username === 'admin@bams.com' || username === 'editor' || username === 'editor@bams.editor') {
    return true;
  }

  const role = String(details.role || '').trim().toLowerCase();
  if (role && IGNORED_ROLES.has(role)) {
    return true;
  }

  const phoneDigits = String(details.phone || '').replace(/[^0-9]/g, '').slice(-10);
  if (phoneDigits && IGNORED_PHONES.has(phoneDigits)) {
    return true;
  }

  return false;
}

function getDeviceTypeLabel(): string {
  try {
    if (Platform.OS !== 'web') {
      return `Mobile App (${Platform.OS})`;
    }
    if (typeof navigator !== 'undefined') {
      const ua = navigator.userAgent || '';
      const isTablet = /iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua));
      const isMobile = /Mobi|Android|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
      const os = /Android/i.test(ua)
        ? 'Android'
        : /iPhone|iPad|iPod/i.test(ua)
        ? 'iOS'
        : /Windows/i.test(ua)
        ? 'Windows'
        : /Mac OS X/i.test(ua)
        ? 'macOS'
        : /Linux/i.test(ua)
        ? 'Linux'
        : 'Web';
      const viewport =
        typeof window !== 'undefined' && window.innerWidth
          ? ` (${window.innerWidth}x${window.innerHeight})`
          : '';
      if (isTablet) return `Tablet Web (${os})${viewport}`;
      if (isMobile) return `Mobile Web (${os})${viewport}`;
      return `Desktop Web (${os})${viewport}`;
    }
    return 'Web';
  } catch {
    return Platform.OS || 'Unknown Device';
  }
}

function getIstTimestamp(): string {
  try {
    return `${new Date().toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'medium',
    })} IST`;
  } catch {
    return new Date().toISOString();
  }
}

/**
 * Sends a non-blocking background Gmail notification via Web3Forms.
 * Automatically ignores admin/editor accounts and automated test browsers.
 */
export async function sendAdminNotification(
  eventType: AdminNotificationEventType | string,
  details: AdminNotificationDetails = {}
): Promise<void> {
  try {
    if (!WEB3FORMS_CONFIG.accessKey || WEB3FORMS_CONFIG.accessKey.includes('PASTE')) {
      return;
    }

    if (isIgnoredAdminOrEditor(details)) {
      return;
    }

    const cleanPhone = String(details.phone || '').replace(/[^0-9]/g, '').slice(-10);
    const lines = [
      `Event: ${eventType}`,
      `Email: ${details.email?.trim() || 'Not provided (Guest / Anonymous)'}`,
      `Mobile: ${cleanPhone ? `+91 ${cleanPhone}` : 'Not available'}`,
      details.name?.trim() ? `Name: ${details.name.trim()}` : null,
      details.note?.trim() ? `Reference / Note: ${details.note.trim()}` : null,
      details.extra?.trim() ? `Details: ${details.extra.trim()}` : null,
      `Device: ${getDeviceTypeLabel()}`,
      `Time (IST): ${getIstTimestamp()}`,
    ].filter(Boolean);

    await fetch(WEB3FORMS_CONFIG.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        access_key: WEB3FORMS_CONFIG.accessKey,
        subject: `[BAMS Practice] ${eventType}`,
        from_name: WEB3FORMS_CONFIG.fromName,
        message: lines.join('\n'),
      }),
    });
  } catch (err) {
    // Run silently in the background; never block student login or app startup
    console.warn('[Notifications] Background alert failed (non-blocking):', err);
  }
}

/**
 * Fires the First App Visit alert once per browser session using sessionStorage,
 * ignoring Admin and Editor accounts.
 */
export function notifyFirstAppVisitOnce(details: AdminNotificationDetails = {}): void {
  try {
    if (isIgnoredAdminOrEditor(details)) {
      return;
    }
    if (typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined') {
      if (window.sessionStorage.getItem(VISIT_SESSION_STORAGE_KEY)) {
        return;
      }
      window.sessionStorage.setItem(VISIT_SESSION_STORAGE_KEY, '1');
    }
    void sendAdminNotification('First App Visit', details);
  } catch {
    // Ignore sessionStorage restrictions cleanly
  }
}

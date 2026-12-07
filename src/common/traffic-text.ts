import type { Locale } from '../i18n/i18n.constants';
import type { I18nService } from '../i18n/i18n.service';

const UNIT: Record<Locale, readonly [string, string, string, string]> = {
  ru: ['Б', 'КБ', 'МБ', 'ГБ'],
  en: ['B', 'KB', 'MB', 'GB'],
  zh: ['字节', 'KB', 'MB', 'GB'],
};

const STEP = [1, 1024, 1024 ** 2, 1024 ** 3] as const;

/** `1,5 ГБ` / `1.5 GB`. Same 1024-based steps as the tariff's gigabytes. */
export function formatTrafficBytes(bytes: number, locale: Locale): string {
  const n = Number.isSafeInteger(bytes) && bytes > 0 ? bytes : 0;
  let unit = 0;
  if (n >= STEP[3]) unit = 3;
  else if (n >= STEP[2]) unit = 2;
  else if (n >= STEP[1]) unit = 1;
  const value = n / STEP[unit];
  const digits = unit === 0 || value >= 100 ? 0 : value >= 10 ? 1 : 2;
  const text = new Intl.NumberFormat(locale, {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  }).format(value);
  return `${text} ${UNIT[locale][unit]}`;
}

/** `1,2 ГБ из 100 ГБ`, or the used amount alone when the key has no limit. */
export function trafficRatio(
  i18n: I18nService,
  locale: Locale,
  used: number,
  limit: number | null,
): string {
  const usedText = formatTrafficBytes(used, locale);
  if (limit === null || limit <= 0) return i18n.t(locale, 'traffic-unlimited', { used: usedText });
  return i18n.t(locale, 'traffic-of', {
    used: usedText,
    limit: formatTrafficBytes(limit, locale),
  });
}

/** `Трафик: 1,2 ГБ из 100 ГБ`. */
export function trafficLine(
  i18n: I18nService,
  locale: Locale,
  used: number,
  limit: number | null,
): string {
  return i18n.t(locale, 'key-traffic', { traffic: trafficRatio(i18n, locale, used, limit) });
}

/**
 * `subscription-userinfo` for client apps. `total` is omitted when there is no limit:
 * a zero total makes clients show the key as already exhausted.
 */
export function subscriptionUserInfo(used: number, limit: number | null, expire: number): string {
  const download = Number.isSafeInteger(used) && used > 0 ? used : 0;
  const parts = ['upload=0', `download=${download}`];
  if (limit !== null && Number.isSafeInteger(limit) && limit > 0) parts.push(`total=${limit}`);
  parts.push(`expire=${expire}`);
  return parts.join('; ');
}

/** Happ and other apps require non-ASCII profile titles as `base64:`. */
export function encodeProfileTitle(title: string): string {
  return `base64:${Buffer.from(title, 'utf8').toString('base64')}`;
}

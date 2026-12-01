import type { Locale } from '../i18n/i18n.constants';

const dictionaries = new Map<Locale, Intl.DisplayNames>();

function dictionary(locale: Locale): Intl.DisplayNames {
  let names = dictionaries.get(locale);
  if (!names) {
    names = new Intl.DisplayNames([locale], { type: 'region' });
    dictionaries.set(locale, names);
  }
  return names;
}

/**
 * Region name for an ISO 3166-1 alpha-2 code, in the user's language.
 * The code is the dictionary key. Unknown codes return null.
 */
export function countryName(code: string, locale: Locale): string | null {
  const upper = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return null;
  const name = dictionary(locale).of(upper);
  if (!name || name.toUpperCase() === upper) return null;
  return name;
}

/** `nl` → `🇳🇱 Нидерланды`. A code that is not two letters is uppercased, with no flag. */
export function serverCountryLabel(code: string, locale: Locale): string {
  const upper = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return upper;
  return `${flagOf(upper)} ${countryName(upper, locale) ?? upper}`;
}

/** Flag and localized name. A missing or non-ISO value becomes an em dash. */
export function placeCountryLabel(code: string | null, locale: Locale): string {
  if (!code || !/^[A-Z]{2}$/.test(code)) return '—';
  return `${flagOf(code)} ${countryName(code, locale) ?? code}`;
}

function flagOf(upper: string): string {
  return String.fromCodePoint(...[...upper].map((char) => 0x1f1e6 + char.charCodeAt(0) - 65));
}

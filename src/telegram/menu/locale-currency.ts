import { Currency } from '../../database/enums';
import type { Locale } from '../../i18n/i18n.constants';

/**
 * Currency on tariff buttons for the interface language.
 * Dollars are the USDT balance (D10): the button sign is `$`.
 * A Chinese locale is not selectable yet; when `zh` is added to
 * `SUPPORTED_LOCALES`, this map must return `Currency.CNY` for it.
 */
const BUTTON_CURRENCY: Record<Locale, Currency> = {
  ru: Currency.RUB,
  en: Currency.USDT,
};

export function currencyForLocale(locale: Locale): Currency {
  return BUTTON_CURRENCY[locale];
}

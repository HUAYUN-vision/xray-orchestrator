import { Currency } from '../../database/enums';
import type { Locale } from '../../i18n/i18n.constants';

/**
 * Currency on tariff buttons for the interface language.
 * Dollars are the USDT balance (D10): the button sign is `$`.
 * Chinese uses yuan (D47, D54).
 */
const BUTTON_CURRENCY: Record<Locale, Currency> = {
  ru: Currency.RUB,
  en: Currency.USDT,
  zh: Currency.CNY,
};

export function currencyForLocale(locale: Locale): Currency {
  return BUTTON_CURRENCY[locale];
}

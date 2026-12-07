import { Currency } from '../../database/enums';
import { currencyForLocale } from './locale-currency';

describe('currencyForLocale', () => {
  it('follows the interface language', () => {
    expect(currencyForLocale('ru')).toBe(Currency.RUB);
    expect(currencyForLocale('en')).toBe(Currency.USDT);
    expect(currencyForLocale('zh')).toBe(Currency.CNY);
  });
});

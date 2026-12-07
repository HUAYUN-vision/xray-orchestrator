import { Logger } from '@nestjs/common';
import { I18nService } from '../i18n/i18n.service';
import {
  encodeProfileTitle,
  formatTrafficBytes,
  subscriptionUserInfo,
  trafficLine,
} from './traffic-text';

const GIB = 1024 ** 3;

describe('traffic text', () => {
  const i18n = new I18nService();

  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it('formats bytes in the locale and keeps tariff gigabytes exact', () => {
    expect(formatTrafficBytes(0, 'ru')).toBe('0 Б');
    expect(formatTrafficBytes(1536, 'ru')).toBe('1,5 КБ');
    expect(formatTrafficBytes(1.5 * GIB, 'ru')).toBe('1,5 ГБ');
    expect(formatTrafficBytes(100 * GIB, 'en')).toBe('100 GB');
    expect(formatTrafficBytes(1.5 * GIB, 'zh')).toBe('1.5 GB');
    expect(formatTrafficBytes(512, 'zh')).toBe('512 字节');
  });

  it('says how much is used out of the limit', () => {
    expect(trafficLine(i18n, 'ru', 1.5 * GIB, 100 * GIB)).toBe('Трафик: 1,5 ГБ из 100 ГБ');
    expect(trafficLine(i18n, 'en', 1024, null)).toBe('Traffic: 1 KB, no limit');
  });

  it('omits total in the client header when the key is unlimited', () => {
    expect(subscriptionUserInfo(1024, null, 10)).toBe('upload=0; download=1024; expire=10');
    expect(subscriptionUserInfo(5, 100 * GIB, 10)).toBe(
      `upload=0; download=5; total=${100 * GIB}; expire=10`,
    );
  });

  it('encodes the profile title so clients accept Cyrillic', () => {
    const title = 'Трафик: 1 КБ, без лимита';
    expect(encodeProfileTitle(title)).toBe(
      `base64:${Buffer.from(title, 'utf8').toString('base64')}`,
    );
  });
});

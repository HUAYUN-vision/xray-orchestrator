import { wantsSubscriptionPage } from './subscription-audience';

const BROWSER =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15';
const HTML = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

describe('wantsSubscriptionPage', () => {
  it.each([
    ['Happ/2.14.1/ios CFNetwork', '*/*', false],
    ['Happ/2.14.1/ios', HTML, false],
    ['v2rayNG/1.9.16', HTML, false],
    ['v2rayN/6.23', '*/*', false],
    ['HiddifyNext/2.5.7 (android)', HTML, false],
    ['Streisand/1.0 CFNetwork', '*/*', false],
    ['FoXray/1.0', HTML, false],
    [BROWSER, HTML, true],
    [BROWSER, 'application/json, text/html;q=0.8', false],
    [BROWSER, '*/*', false],
    [BROWSER, undefined, false],
    ['TelegramBot (like TwitterBot)', '*/*', true],
    ['Mozilla/5.0 (compatible; vkShare; +http://vk.com/dev/Share)', '*/*', true],
    ['facebookexternalhit/1.1', undefined, true],
    ['WhatsApp/2.23.20.0', '*/*', true],
    ['curl/8.7.1', HTML, false],
    [undefined, HTML, false],
  ])('%p + %p → page %p', (ua, accept, page) => {
    expect(wantsSubscriptionPage(ua, accept)).toBe(page);
  });

  it('joins repeated header values', () => {
    expect(wantsSubscriptionPage([BROWSER], ['text/html', '*/*;q=0.8'])).toBe(true);
  });
});

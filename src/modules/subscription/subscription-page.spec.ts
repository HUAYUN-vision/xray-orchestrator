import {
  formatSubscriptionExpiry,
  renderSubscriptionPage,
  type SubscriptionPage,
} from './subscription-page';

const page: SubscriptionPage = {
  locale: 'ru',
  name: 'Huayun VPN',
  heading: 'Подписка',
  status: 'Активна',
  trafficLabel: 'Трафик',
  traffic: '1 КБ, без лимита',
  expiresLabel: 'Действует до',
  expires: '1 января 2027 г., 00:00 UTC',
  serversLabel: 'Серверы',
  servers: ['🇳🇱 Нидерланды', '🇩🇪 Германия'],
  serversEmpty: 'Серверы появятся, когда хотя бы один будет доступен',
  hint: 'Откройте эту ссылку в приложении.',
  description: '1 КБ, без лимита. Действует до: 1 января 2027 г., 00:00 UTC',
  logoUrl: 'https://bot.example.com/api/sub/logo.jpg',
};

describe('renderSubscriptionPage', () => {
  const html = renderSubscriptionPage(page);

  it('shows the logo, the facts and the preview tags', () => {
    expect(html).toContain('src="logo.jpg"');
    expect(html).toContain('alt="Huayun VPN"');
    expect(html).toContain('Активна');
    expect(html).toContain('1 КБ, без лимита');
    expect(html).toContain('1 января 2027 г., 00:00 UTC');
    expect(html).toContain('🇳🇱 Нидерланды');
    expect(html).toContain(
      'property="og:image" content="https://bot.example.com/api/sub/logo.jpg"',
    );
    expect(html).toContain('property="og:title" content="Huayun VPN"');
    expect(html).toContain('name="twitter:card" content="summary"');
    expect(html).toContain('name="robots" content="noindex, noarchive"');
  });

  it('escapes text that would break the markup', () => {
    const hostile = renderSubscriptionPage({
      ...page,
      name: '<script>alert(1)</script>',
      servers: ['<img onerror="alert(1)">'],
      description: 'a "quote" & more',
      logoUrl: 'https://bot.example.com/api/sub/logo.jpg?x=">',
    });
    expect(hostile).not.toContain('<script>');
    expect(hostile).not.toContain('<img onerror');
    expect(hostile).toContain('&lt;script&gt;');
    expect(hostile).toContain('a &quot;quote&quot; &amp; more');
    expect(hostile).toContain('logo.jpg?x=&quot;&gt;');
  });

  it('says when no server is reachable', () => {
    const empty = renderSubscriptionPage({ ...page, servers: [] });
    expect(empty).toContain('Серверы появятся, когда хотя бы один будет доступен');
    expect(empty).not.toContain('<ul>');
  });
});

describe('formatSubscriptionExpiry', () => {
  it('prints the instant in UTC', () => {
    const text = formatSubscriptionExpiry(new Date('2027-01-01T00:00:00Z'), 'ru');
    expect(text).toContain('2027');
    expect(text.endsWith(' UTC')).toBe(true);
  });
});

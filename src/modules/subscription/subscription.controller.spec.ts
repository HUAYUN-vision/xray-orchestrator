import type { Server } from 'node:http';
import { Logger, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import helmet from 'helmet';
import request from 'supertest';
import { encodeProfileTitle } from '../../common/traffic-text';
import { SiteVisitsRepository } from '../../database/repositories/site-visits.repository';
import { CountryService } from '../geo/country.service';
import type { SubscriptionPageContent } from './subscription-page';
import { SubscriptionController } from './subscription.controller';
import { SubscriptionService } from './subscription.service';

const VALUE = '0b3f2c1e-8a7d-4c3b-9e2f-1a2b3c4d5e6f';
const BROWSER =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15';
const HTML_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

const page: SubscriptionPageContent = {
  locale: 'ru',
  name: 'Huayun VPN',
  heading: 'Подписка',
  status: 'Активна',
  trafficLabel: 'Трафик',
  traffic: '1 КБ, без лимита',
  expiresLabel: 'Действует до',
  expires: '1 января 2027 г., 00:00 UTC',
  serversLabel: 'Серверы',
  servers: ['🇳🇱 Нидерланды'],
  serversEmpty: 'пусто',
  hint: 'Откройте ссылку в приложении',
  description: '1 КБ, без лимита. Действует до: 1 января 2027 г., 00:00 UTC',
};

describe('SubscriptionController', () => {
  const build = jest.fn();
  const logoUrl = jest.fn(() => 'https://bot.example.com/api/sub/logo.jpg');

  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  beforeEach(() => {
    build.mockReset();
    build.mockImplementation((_id: string, format: string) =>
      Promise.resolve({
        body:
          format === 'happ'
            ? 'happ://routing/onadd/test'
            : format === 'singbox'
              ? { secret: 'reality-key' }
              : [{ secret: 'reality-key' }],
        userInfo: 'upload=0; download=1; expire=1',
        title: 'Huayun VPN',
        page,
      }),
    );
  });

  async function http() {
    const moduleRef = await Test.createTestingModule({
      controllers: [SubscriptionController],
      providers: [
        { provide: SubscriptionService, useValue: { build, logoUrl } },
        { provide: SiteVisitsRepository, useValue: { noteSubscription: jest.fn() } },
        { provide: CountryService, useValue: { code: jest.fn() } },
      ],
    }).compile();
    const app = moduleRef.createNestApplication();
    app.use(helmet());
    app.setGlobalPrefix('api');
    await app.init();
    return app;
  }

  function httpServer(app: INestApplication): Server {
    return app.getHttpServer() as Server;
  }

  it('serves the profile logo', async () => {
    const app = await http();
    const res = await request(httpServer(app)).get('/api/sub/logo.jpg').expect(200);
    expect(res.headers['content-type']).toMatch(/image\/jpeg/);
    expect(res.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(res.headers['x-robots-tag']).toBeUndefined();
    expect(res.body[0]).toBe(0xff);
    expect(res.body[1]).toBe(0xd8);
    await app.close();
  });

  it('gives Happ links and keeps the config out of the browser page', async () => {
    const app = await http();
    const server = httpServer(app);

    const json = await request(server)
      .get(`/api/sub/${VALUE}`)
      .set('User-Agent', 'Happ/2.14.1/ios')
      .set('Accept', HTML_ACCEPT)
      .expect(200);
    expect(json.headers['content-type']).toMatch(/text\/plain/);
    expect(json.headers['x-robots-tag']).toBe('noindex, noarchive');
    expect(json.headers.vary).toContain('User-Agent, Accept');
    expect(json.headers['profile-title']).toBe(encodeProfileTitle('Huayun VPN'));
    expect(json.headers['subscription-userinfo']).toBe('upload=0; download=1; expire=1');
    expect(json.text).toBe('happ://routing/onadd/test');

    const html = await request(server)
      .get(`/api/sub/${VALUE}`)
      .set('User-Agent', BROWSER)
      .set('Accept', HTML_ACCEPT)
      .expect(200);
    expect(html.headers['content-type']).toMatch(/text\/html/);
    expect(html.headers['x-robots-tag']).toBe('noindex, noarchive');
    expect(html.headers['content-security-policy']).toContain("style-src 'unsafe-inline'");
    expect(html.text).toContain('name="robots" content="noindex, noarchive"');
    expect(html.text).toContain('src="logo.jpg"');
    expect(html.text).toContain('og:image');
    expect(html.text).toContain('Подписка');
    expect(html.text).not.toContain('reality-key');

    const preview = await request(server)
      .get(`/api/sub/${VALUE}`)
      .set('User-Agent', 'TelegramBot (like TwitterBot)')
      .set('Accept', '*/*')
      .expect(200);
    expect(preview.headers['content-type']).toMatch(/text\/html/);

    const hiddify = await request(server)
      .get(`/api/sub/${VALUE}`)
      .set('User-Agent', 'HiddifyNext/2.5.7')
      .expect(200);
    expect(hiddify.headers['x-robots-tag']).toBe('noindex, noarchive');
    expect(hiddify.body).toEqual({ secret: 'reality-key' });

    await app.close();
  });

  it.each([BROWSER, 'Happ/2.14.1/ios', 'HiddifyNext/2.5.7'])(
    'serves Xray JSON at the explicit URL for %s',
    async (agent) => {
      const app = await http();
      try {
        const res = await request(httpServer(app))
          .get(`/api/sub/${VALUE}/json`)
          .set('User-Agent', agent)
          .set('Accept', HTML_ACCEPT)
          .expect('Content-Type', /application\/json/)
          .expect(200);
        expect(build).toHaveBeenCalledWith(VALUE, 'xray');
        expect(res.body).toEqual([{ secret: 'reality-key' }]);
      } finally {
        await app.close();
      }
    },
  );

  it('answers 404 for an unknown key in the browser too', async () => {
    build.mockResolvedValue(null);
    const app = await http();
    await request(httpServer(app))
      .get(`/api/sub/${VALUE}`)
      .set('User-Agent', BROWSER)
      .set('Accept', HTML_ACCEPT)
      .expect(404)
      .expect('x-robots-tag', 'noindex, noarchive');
    await app.close();
  });
});

import { Logger } from '@nestjs/common';
import { encodeProfileTitle } from '../../common/traffic-text';
import type { AppConfigService } from '../../config/app-config.service';
import type { Env } from '../../config/env.validation';
import type { UserKey } from '../../database/entities';
import type { ServersRepository } from '../../database/repositories/servers.repository';
import type { SiteVisitsRepository } from '../../database/repositories/site-visits.repository';
import type { UserKeysRepository } from '../../database/repositories/user-keys.repository';
import type { UsersRepository } from '../../database/repositories/users.repository';
import { I18nService } from '../../i18n/i18n.service';
import { XrayService } from '../xray/xray.service';
import { VISITED_DIRECT_CACHE_MS } from '../xray/direct-domains';
import { SINGBOX_DIRECT_CIDRS, SINGBOX_DIRECT_SUFFIXES } from '../xray/singbox-client-config';
import {
  DIRECT_IP_CIDRS,
  XRAY_CN_DNS_DOMAINS,
  XRAY_DIRECT_DOMAINS,
  XRAY_RU_DNS_DOMAINS,
} from '../xray/xray-client-config';
import { detectFormat, SubscriptionService, serverLabel } from './subscription.service';

const KEY_ID = '0b3f2c1e-8a7d-4c3b-9e2f-1a2b3c4d5e6f';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const GIB = 1024 ** 3;
const params = { publicKey: 'PK', serverName: 'www.cloudflare.com', port: 443, shortId: 'ab' };
const server = (code: string) => ({ code, host: `${code}.example.com`, apiPort: 440, apiKey: 'k' });

describe('SubscriptionService', () => {
  const key = {
    id: KEY_ID,
    userId: USER_ID,
    trafficUsed: 1024,
    trafficLimit: null,
    expiresAt: new Date('2027-01-01T00:00:00Z'),
  } as UserKey;
  const findActive = jest.fn();
  const findEnabled = jest.fn();
  const findByIds = jest.fn();
  const getRealityParams = jest.fn();
  const forget = jest.fn();
  const listHostsByCountry = jest.fn();
  const env: Partial<Env> = { PUBLIC_URL: 'https://bot.example.com', GLOBAL_PREFIX: 'api' };
  let service: SubscriptionService;

  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  beforeEach(() => {
    jest.resetAllMocks();
    findActive.mockResolvedValue(key);
    findEnabled.mockResolvedValue([server('nl'), server('de')]);
    findByIds.mockResolvedValue([{ id: USER_ID, language: null }]);
    getRealityParams.mockResolvedValue(params);
    listHostsByCountry.mockResolvedValue([]);
    service = new SubscriptionService(
      { findActive } as unknown as UserKeysRepository,
      { findEnabled } as unknown as ServersRepository,
      { findByIds } as unknown as UsersRepository,
      new I18nService(),
      { getRealityParams, forget } as unknown as XrayService,
      { get: (k: keyof Env) => env[k] } as AppConfigService,
      { listHostsByCountry } as unknown as SiteVisitsRepository,
    );
  });

  it('shares one direct profile across all Happ servers', async () => {
    const lines = ((await service.build(KEY_ID, 'happ'))!.body as string).split('\n');
    expect(lines).toHaveLength(3);
    const prefix = 'happ://routing/onadd/';
    expect(lines[0].startsWith(prefix)).toBe(true);
    const profile = JSON.parse(Buffer.from(lines[0].slice(prefix.length), 'base64').toString()) as {
      DirectIp: string[];
      DirectSites: string[];
    };
    expect(profile.DirectIp).toEqual(DIRECT_IP_CIDRS);
    expect(profile.DirectSites).toEqual(expect.arrayContaining(XRAY_DIRECT_DOMAINS));
    for (const link of lines.slice(1))
      expect(link.startsWith('vless://' + KEY_ID + '@')).toBe(true);
  });

  it('returns null for an unknown or inactive key', async () => {
    findActive.mockResolvedValue(null);
    await expect(service.build(KEY_ID)).resolves.toBeNull();
  });

  it('builds a config per server with TLD/extra direct routing and no geo files', async () => {
    const configs = (await service.build(KEY_ID))!.body as Record<string, unknown>[];
    expect(configs.map((c) => c.remarks)).toEqual(['🇳🇱 Нидерланды', '🇩🇪 Германия']);
    expect(JSON.stringify(configs)).not.toMatch(/geosite:|geoip:/);

    const routing = configs[0].routing as {
      domainStrategy: string;
      rules: Record<string, unknown>[];
    };
    expect(routing.domainStrategy).toBe('IPOnDemand');
    expect(routing.rules[0]).toMatchObject({ domain: XRAY_DIRECT_DOMAINS, outboundTag: 'direct' });
    expect(routing.rules[1]).toMatchObject({
      ip: DIRECT_IP_CIDRS,
      outboundTag: 'direct',
    });
    expect(routing.rules.at(-1)).toMatchObject({ network: 'tcp,udp', outboundTag: 'proxy' });

    const dns = configs[0].dns as { queryStrategy: string; servers: { address: string }[] };
    expect(dns.queryStrategy).toBe('UseIPv4');
    expect(dns.servers[0]).toMatchObject({ address: '77.88.8.8', domains: XRAY_RU_DNS_DOMAINS });
    expect(dns.servers[1]).toMatchObject({ address: '223.5.5.5', domains: XRAY_CN_DNS_DOMAINS });
  });

  it('adds the top visited RU and CN hosts to direct and to the matching DNS', async () => {
    listHostsByCountry.mockResolvedValue([
      { host: 'yandex.ru', country: 'RU', hits: 1000 },
      { host: 'vk.com', country: 'RU', hits: 900 },
      { host: 'cdn.example', country: 'RU', hits: 40 },
      { host: 'pay.example', country: 'CN', hits: 30 },
      { host: 'swiss.example', country: 'CH', hits: 20 },
      { host: 'idle.example', country: 'RU', hits: 0 },
    ]);
    const configs = (await service.build(KEY_ID))!.body as Record<string, unknown>[];
    const routing = configs[0].routing as { rules: { domain: string[] }[] };
    expect(routing.rules[0].domain).toEqual(
      expect.arrayContaining(['domain:cdn.example', 'domain:pay.example']),
    );
    expect(routing.rules[0].domain.filter((name) => name === 'domain:yandex.ru')).toEqual([]);
    expect(routing.rules[0].domain.filter((name) => name === 'domain:vk.com')).toHaveLength(1);
    const dns = configs[0].dns as { servers: { domains: string[] }[] };
    expect(dns.servers[0].domains).toEqual(expect.arrayContaining(['domain:cdn.example']));
    expect(dns.servers[0].domains).not.toEqual(expect.arrayContaining(['domain:pay.example']));
    expect(dns.servers[1].domains).toEqual(expect.arrayContaining(['domain:pay.example']));
    expect(dns.servers[1].domains).not.toEqual(expect.arrayContaining(['domain:cdn.example']));
    expect(JSON.stringify(configs)).not.toMatch(/swiss\.example|idle\.example/);

    const singbox = (await service.build(KEY_ID, 'singbox'))!.body as {
      route: { rules: { domain_suffix?: string[] }[] };
    };
    expect(singbox.route.rules[1].domain_suffix).toEqual(
      expect.arrayContaining([...SINGBOX_DIRECT_SUFFIXES, 'cdn.example', 'pay.example']),
    );
    expect(listHostsByCountry).toHaveBeenCalledTimes(1);
  });

  it('keeps the static list when the visited-host query fails', async () => {
    listHostsByCountry.mockRejectedValue(new Error('db down'));
    const configs = (await service.build(KEY_ID))!.body as Record<string, unknown>[];
    const routing = configs[0].routing as { rules: { domain: string[] }[] };
    expect(routing.rules[0].domain).toEqual(XRAY_DIRECT_DOMAINS);
  });

  it('re-reads visited hosts after the cache window', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);
    listHostsByCountry.mockResolvedValue([{ host: 'cdn.example', country: 'RU', hits: 4 }]);
    await service.build(KEY_ID);
    await service.build(KEY_ID);
    expect(listHostsByCountry).toHaveBeenCalledTimes(1);
    now.mockReturnValue(1_000 + VISITED_DIRECT_CACHE_MS);
    await service.build(KEY_ID);
    expect(listHostsByCountry).toHaveBeenCalledTimes(2);
    now.mockRestore();
  });

  function remarks(sub: { body: unknown } | null): string[] {
    return (sub!.body as { remarks: string }[]).map((config) => config.remarks);
  }

  async function flushProbes(): Promise<void> {
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
  }

  it('does not wait for a marked server and probes it after the body is ready', async () => {
    const de = { ...server('de'), unreachableSince: new Date('2026-12-04T12:00:00Z') };
    findEnabled.mockResolvedValue([server('nl'), de]);
    const sub = await service.build(KEY_ID);
    expect(remarks(sub)).toEqual(['🇳🇱 Нидерланды']);
    expect(getRealityParams).not.toHaveBeenCalledWith(expect.objectContaining({ code: 'de' }));
    expect(forget).not.toHaveBeenCalled();

    await flushProbes();
    expect(forget).toHaveBeenCalledWith(expect.objectContaining({ host: 'de.example.com' }));
    expect(getRealityParams).toHaveBeenCalledWith(expect.objectContaining({ code: 'de' }));
    expect(remarks(sub)).toEqual(['🇳🇱 Нидерланды']);
  });

  it('starts one background probe per host while the previous one is in flight', async () => {
    findEnabled.mockResolvedValue([
      { ...server('de'), unreachableSince: new Date('2026-12-04T12:00:00Z') },
    ]);
    await Promise.all([service.build(KEY_ID), service.build(KEY_ID)]);
    await flushProbes();
    expect(forget).toHaveBeenCalledTimes(1);
  });

  it('includes the server on the next build after the probe clears the mark', async () => {
    let deSince: Date | null = new Date('2026-12-04T12:00:00Z');
    findEnabled.mockImplementation(() =>
      Promise.resolve([server('nl'), { ...server('de'), unreachableSince: deSince }]),
    );
    const run = jest.fn((_node: { code: string }) =>
      Promise.resolve(['PUB\n', 'www.cloudflare.com\n', '443\n', 'abcd\n']),
    );
    const clearUnreachable = jest.fn((host: string) => {
      if (host.startsWith('de.')) deSince = null;
      return Promise.resolve();
    });
    const probed = new SubscriptionService(
      { findActive } as unknown as UserKeysRepository,
      { findEnabled } as unknown as ServersRepository,
      { findByIds } as unknown as UsersRepository,
      new I18nService(),
      new XrayService(
        { run } as never,
        {
          markUnreachable: jest.fn().mockResolvedValue(undefined),
          clearUnreachable,
        } as never,
      ),
      { get: (k: keyof Env) => env[k] } as AppConfigService,
      { listHostsByCountry } as unknown as SiteVisitsRepository,
    );

    expect(remarks(await probed.build(KEY_ID))).toEqual(['🇳🇱 Нидерланды']);
    expect(run.mock.calls.map((call) => call[0].code)).toEqual(['nl']);
    await flushProbes();
    expect(clearUnreachable).toHaveBeenCalledWith('de.example.com');
    expect(remarks(await probed.build(KEY_ID))).toEqual(['🇳🇱 Нидерланды', '🇩🇪 Германия']);
    expect(run.mock.calls.map((call) => call[0].code)).toEqual(['nl', 'de']);
  });

  it('skips unreachable servers instead of failing', async () => {
    getRealityParams.mockImplementation((s: { code: string }) =>
      s.code === 'de' ? Promise.reject(new Error('timeout')) : Promise.resolve(params),
    );
    const sub = await service.build(KEY_ID);
    expect(sub!.body).toHaveLength(1);
  });

  it('singbox: one config with all servers, auto-select and direct routing', async () => {
    const config = (await service.build(KEY_ID, 'singbox'))!.body as {
      outbounds: Record<string, unknown>[];
      route: {
        rules: Record<string, unknown>[];
        rule_set?: Record<string, unknown>[];
        final: string;
      };
    };
    expect(config.outbounds[0]).toMatchObject({
      type: 'selector',
      tag: 'proxy',
      outbounds: ['auto', '🇳🇱 Нидерланды', '🇩🇪 Германия'],
    });
    expect(config.outbounds[1]).toMatchObject({
      type: 'urltest',
      outbounds: ['🇳🇱 Нидерланды', '🇩🇪 Германия'],
    });
    expect(config.outbounds[2]).toMatchObject({
      type: 'vless',
      tag: '🇳🇱 Нидерланды',
      server: 'nl.example.com',
      server_port: 443,
      uuid: KEY_ID,
      flow: 'xtls-rprx-vision',
      tls: {
        server_name: 'www.cloudflare.com',
        reality: { enabled: true, public_key: 'PK', short_id: 'ab' },
      },
    });
    expect(JSON.stringify(config)).not.toMatch(/geosite|geoip|rule_set/);
    expect(config.route.rules[0]).toMatchObject({
      ip_cidr: SINGBOX_DIRECT_CIDRS,
      outbound: 'direct',
    });
    expect(config.route.rules[1]).toMatchObject({
      domain_suffix: SINGBOX_DIRECT_SUFFIXES,
      outbound: 'direct',
    });
    expect(config.route.rule_set).toBeUndefined();
    expect(config.route.final).toBe('proxy');
  });

  it('names the profile after the VPN and reports traffic in userinfo', async () => {
    const sub = await service.build(KEY_ID);
    expect(sub!.userInfo).toBe('upload=0; download=1024; expire=1798761600');
    expect(sub!.title).toBe('Huayun VPN');
    expect(sub!.page).toMatchObject({
      locale: 'ru',
      name: 'Huayun VPN',
      heading: 'Подписка',
      traffic: '1 КБ, без лимита',
      servers: ['🇳🇱 Нидерланды', '🇩🇪 Германия'],
    });
    expect(sub!.page.expires).toContain('2027');
    expect(sub!.page.expires.endsWith(' UTC')).toBe(true);
    expect(JSON.stringify(sub!.page)).not.toContain('nl.example.com');
    expect(JSON.stringify(sub!.page)).not.toContain('PK');
    expect(encodeProfileTitle(sub!.title)).toBe(
      `base64:${Buffer.from(sub!.title, 'utf8').toString('base64')}`,
    );

    findActive.mockResolvedValue({
      ...key,
      trafficUsed: Math.round(1.5 * GIB),
      trafficLimit: 100 * GIB,
    });
    findByIds.mockResolvedValue([{ id: USER_ID, language: 'en' }]);
    const limited = await service.build(KEY_ID);
    expect(limited!.userInfo).toBe(
      `upload=0; download=${Math.round(1.5 * GIB)}; total=${100 * GIB}; expire=1798761600`,
    );
    expect(limited!.title).toBe('Huayun VPN');
    expect(limited!.page.heading).toBe('Subscription');
    expect(limited!.page.traffic).toBe('1.5 GB of 100 GB');
    expect((limited!.body as { remarks: string }[])[0].remarks).toBe('🇳🇱 Netherlands');
  });

  it('builds the public URL', () => {
    expect(service.buildUrl(KEY_ID)).toBe(`https://bot.example.com/api/sub/${KEY_ID}`);
    expect(service.logoUrl()).toBe('https://bot.example.com/api/sub/logo.jpg');
  });
});

describe('detectFormat', () => {
  it.each([
    ['HiddifyNext/2.5.7 (android) like ClashMeta v2ray sing-box', 'singbox'],
    ['Hiddify/1.0', 'singbox'],
    ['v2rayNG/1.9.16', 'xray'],
    ['Happ/1.0', 'happ'],
    [undefined, 'xray'],
  ])('%p → %p', (ua, format) => {
    expect(detectFormat(ua)).toBe(format);
  });
});

describe('serverLabel', () => {
  it.each([
    ['nl', 'ru', '🇳🇱 Нидерланды'],
    ['DE', 'en', '🇩🇪 Germany'],
    ['eu-1', 'ru', 'EU-1'],
  ] as const)('%p (%s) → %p', (code, locale, label) => {
    expect(serverLabel(code, locale)).toBe(label);
  });
});

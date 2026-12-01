import {
  buildXrayClientConfig,
  DIRECT_DNS_IPS,
  PRIVATE_CIDRS,
  XRAY_CN_DNS_DOMAINS,
  XRAY_DIRECT_DOMAINS,
  XRAY_RU_DNS_DOMAINS,
} from './xray-client-config';

const params = { publicKey: 'PK', serverName: 'www.cloudflare.com', port: 443, shortId: 'ab' };

describe('buildXrayClientConfig', () => {
  const config = buildXrayClientConfig({
    clientId: 'client-id',
    host: 'nl.example.com',
    params,
    label: '🇳🇱 NL',
  });

  it('sends RU/CN zones and extras direct without geosite or geoip', () => {
    const json = JSON.stringify(config);
    expect(json).not.toMatch(/geosite:/);
    expect(json).not.toMatch(/geoip:/);

    const routing = config.routing as {
      domainStrategy: string;
      rules: Record<string, unknown>[];
    };
    expect(routing.domainStrategy).toBe('AsIs');
    expect(routing.rules[0]).toMatchObject({
      domain: XRAY_DIRECT_DOMAINS,
      outboundTag: 'direct',
    });
    expect(routing.rules[1]).toMatchObject({
      ip: [...DIRECT_DNS_IPS, ...PRIVATE_CIDRS],
      outboundTag: 'direct',
    });
    expect(routing.rules.at(-1)).toMatchObject({ network: 'tcp,udp', outboundTag: 'proxy' });
    expect(XRAY_DIRECT_DOMAINS).toEqual(
      expect.arrayContaining([
        'domain:ru',
        'domain:cn',
        'domain:vk.com',
        'domain:apple.com',
        'domain:icloud.com',
        'domain:apple',
      ]),
    );
  });

  it('resolves RU names via Yandex and CN names via AliDNS', () => {
    const dns = config.dns as { queryStrategy: string; servers: Record<string, unknown>[] };
    expect(dns.queryStrategy).toBe('UseIPv4');
    expect(dns.servers[0]).toMatchObject({
      address: '77.88.8.8',
      domains: XRAY_RU_DNS_DOMAINS,
      skipFallback: true,
    });
    expect(dns.servers[1]).toMatchObject({
      address: '223.5.5.5',
      domains: XRAY_CN_DNS_DOMAINS,
      skipFallback: true,
    });
  });

  it('sends a visited RU host via Yandex and a visited CN host via AliDNS', () => {
    const withExtra = buildXrayClientConfig({
      clientId: 'client-id',
      host: 'nl.example.com',
      params,
      label: '🇳🇱 NL',
      extraDirect: [
        { host: 'cdn.example', country: 'RU' },
        { host: 'pay.example', country: 'CN' },
      ],
    });
    const routing = withExtra.routing as { rules: { domain: string[] }[] };
    expect(routing.rules[0].domain).toEqual([
      ...XRAY_DIRECT_DOMAINS,
      'domain:cdn.example',
      'domain:pay.example',
    ]);
    const dns = withExtra.dns as { servers: { domains: string[] }[] };
    expect(dns.servers[0].domains).toEqual([...XRAY_RU_DNS_DOMAINS, 'domain:cdn.example']);
    expect(dns.servers[1].domains).toEqual([...XRAY_CN_DNS_DOMAINS, 'domain:pay.example']);
  });
});

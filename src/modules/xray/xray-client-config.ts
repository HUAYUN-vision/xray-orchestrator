import { DIRECT_COUNTRY_CIDRS } from './direct-cidrs';
import {
  ALL_DIRECT_DOMAINS,
  asXrayDomains,
  CN_DIRECT_DOMAINS,
  RU_DIRECT_DOMAINS,
  type VisitedDirectHost,
} from './direct-domains';
import type { RealityParams } from './xray.service';

/**
 * Private, link-local and carrier-grade NAT ranges: never send them through the VPN.
 * Inlined so the client does not need `geoip.dat`.
 */
export const PRIVATE_CIDRS = [
  '10.0.0.0/8',
  '172.16.0.0/12',
  '192.168.0.0/16',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '100.64.0.0/10',
  '::1/128',
  'fc00::/7',
  'fe80::/10',
];

export const XRAY_DIRECT_DOMAINS = asXrayDomains(ALL_DIRECT_DOMAINS);
export const XRAY_RU_DNS_DOMAINS = asXrayDomains(RU_DIRECT_DOMAINS);
export const XRAY_CN_DNS_DOMAINS = asXrayDomains(CN_DIRECT_DOMAINS);

/** Yandex DNS. The address is listed in the IP rule so the query goes direct. */
const YANDEX_DNS = '77.88.8.8';
/** AliDNS. The address is listed in the IP rule so the query goes direct. */
const ALIDNS = '223.5.5.5';

export const DIRECT_DNS_IPS = [YANDEX_DNS, ALIDNS];

/**
 * Addresses that skip the proxy: the two direct resolvers, private ranges, and
 * the Russia / mainland-China prefix snapshot. One array so every server config
 * shares it.
 */
export const DIRECT_IP_CIDRS: readonly string[] = [
  ...DIRECT_DNS_IPS,
  ...PRIVATE_CIDRS,
  ...DIRECT_COUNTRY_CIDRS,
];

export interface ClientConfigInput {
  clientId: string;
  host: string;
  params: RealityParams;
  /** Profile name shown in the client app. */
  label: string;
  /** Visited RU/CN hosts added on top of the static direct list (D40). */
  extraDirect?: readonly VisitedDirectHost[];
}

/**
 * Full Xray client config for one server: VLESS + Reality outbound.
 * Russian and Chinese sites and private networks go direct, everything else through the proxy.
 * Understood by Xray-based apps: Happ, v2rayN, v2rayNG, Streisand, V2Box, INCY (xray-json subscriptions).
 * Not by Hiddify: it runs sing-box, see singbox-client-config.ts.
 *
 * Routing uses `domain:ru` / `domain:cn` (the whole zone) plus a short extra list for
 * services on other suffixes, then the inlined Russia and mainland-China prefixes.
 * No `geosite:` / `geoip:`: Happ on iOS has a 50 MB tunnel limit and cannot load
 * those dat files.
 *
 * `domainStrategy` is `IPOnDemand`. A domain rule matches the name and does not
 * resolve. An IP rule resolves a name that missed the domain list, then matches
 * the prefix snapshot. `IPIfNonMatch` would not: the final `network` rule matches
 * first, so the lookup never runs. `AsIs` would leave a named connection on the
 * proxy even when its address is in Russia or mainland China.
 */
function hostsIn(extra: readonly VisitedDirectHost[], country: 'RU' | 'CN'): string[] {
  return extra.filter((row) => row.country === country).map((row) => row.host);
}

export function buildXrayClientConfig(input: ClientConfigInput): Record<string, unknown> {
  const { clientId, host, params, label } = input;
  const extra = input.extraDirect ?? [];
  const directDomains = [...XRAY_DIRECT_DOMAINS, ...asXrayDomains(extra.map((row) => row.host))];
  const ruDomains = [...XRAY_RU_DNS_DOMAINS, ...asXrayDomains(hostsIn(extra, 'RU'))];
  const cnDomains = [...XRAY_CN_DNS_DOMAINS, ...asXrayDomains(hostsIn(extra, 'CN'))];
  return {
    remarks: label,
    log: { loglevel: 'warning' },
    dns: {
      queryStrategy: 'UseIPv4',
      servers: [
        {
          address: YANDEX_DNS,
          domains: ruDomains,
          skipFallback: true,
          timeoutMs: 1000,
        },
        {
          address: ALIDNS,
          domains: cnDomains,
          skipFallback: true,
          timeoutMs: 1000,
        },
        '8.8.8.8',
        '1.1.1.1',
      ],
    },
    inbounds: [
      {
        tag: 'socks-in',
        listen: '127.0.0.1',
        port: 10808,
        protocol: 'socks',
        settings: { udp: true },
        sniffing: { enabled: true, destOverride: ['http', 'tls', 'quic'] },
      },
      {
        tag: 'http-in',
        listen: '127.0.0.1',
        port: 10809,
        protocol: 'http',
        sniffing: { enabled: true, destOverride: ['http', 'tls', 'quic'] },
      },
    ],
    outbounds: [
      {
        tag: 'proxy',
        protocol: 'vless',
        settings: {
          vnext: [
            {
              address: host,
              port: params.port,
              users: [{ id: clientId, encryption: 'none', flow: 'xtls-rprx-vision' }],
            },
          ],
        },
        streamSettings: {
          network: 'tcp',
          security: 'reality',
          realitySettings: {
            serverName: params.serverName,
            fingerprint: 'firefox',
            publicKey: params.publicKey,
            shortId: params.shortId,
          },
        },
      },
      {
        tag: 'direct',
        protocol: 'freedom',
        streamSettings: { sockopt: { domainStrategy: 'UseIPv4' } },
      },
      { tag: 'block', protocol: 'blackhole' },
    ],
    routing: {
      domainStrategy: 'IPOnDemand',
      rules: [
        { type: 'field', domain: directDomains, outboundTag: 'direct' },
        { type: 'field', ip: DIRECT_IP_CIDRS, outboundTag: 'direct' },
        { type: 'field', network: 'tcp,udp', outboundTag: 'proxy' },
      ],
    },
  };
}

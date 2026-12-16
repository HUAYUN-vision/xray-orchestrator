import { DIRECT_COUNTRY_CIDRS } from './direct-cidrs';
import { ALL_DIRECT_DOMAINS, asSingboxSuffixes, type VisitedDirectHost } from './direct-domains';
import { PRIVATE_CIDRS } from './xray-client-config';
import type { RealityParams } from './xray.service';

export interface SingboxServer {
  /** Outbound tag, shown as the server name in the client app. */
  label: string;
  host: string;
  params: RealityParams;
}

export interface SingboxConfigInput {
  clientId: string;
  servers: SingboxServer[];
  /** Visited RU/CN hosts added on top of the static direct list (D40). */
  extraDirect?: readonly VisitedDirectHost[];
}

export const SINGBOX_DIRECT_SUFFIXES = asSingboxSuffixes(ALL_DIRECT_DOMAINS);

/** Private ranges plus the Russia / mainland-China prefix snapshot. CIDR only. */
export const SINGBOX_DIRECT_CIDRS: readonly string[] = [...PRIVATE_CIDRS, ...DIRECT_COUNTRY_CIDRS];

/**
 * sing-box client config for Hiddify (it runs sing-box and rejects xray-json).
 * One config with all servers: a selector with automatic choice by latency (urltest).
 * Russian and Chinese sites go direct via ccTLD suffixes and a short extra list.
 * Private networks and the Russia / mainland-China prefix snapshot are inlined.
 * No remote rule-sets: geosite-cn / geoip-cn exceed the memory budget of mobile
 * tun devices the same way Xray dat files do in Happ.
 * No inbounds/dns: Hiddify builds them from its own settings (TUN/proxy mode, DNS).
 * Route rules use the `outbound` field, not `action`: older sing-box cores in Hiddify understand it.
 */
export function buildSingboxClientConfig(input: SingboxConfigInput): Record<string, unknown> {
  const { clientId, servers } = input;
  const tags = servers.map((s) => s.label);
  const directSuffixes = [
    ...SINGBOX_DIRECT_SUFFIXES,
    ...asSingboxSuffixes((input.extraDirect ?? []).map((row) => row.host)),
  ];
  return {
    log: { level: 'warn' },
    outbounds: [
      { type: 'selector', tag: 'proxy', outbounds: ['auto', ...tags], default: 'auto' },
      {
        type: 'urltest',
        tag: 'auto',
        outbounds: tags,
        url: 'https://www.gstatic.com/generate_204',
        interval: '10m',
      },
      ...servers.map((s) => ({
        type: 'vless',
        tag: s.label,
        server: s.host,
        server_port: s.params.port,
        uuid: clientId,
        flow: 'xtls-rprx-vision',
        packet_encoding: 'xudp',
        tls: {
          enabled: true,
          server_name: s.params.serverName,
          utls: { enabled: true, fingerprint: 'firefox' },
          reality: { enabled: true, public_key: s.params.publicKey, short_id: s.params.shortId },
        },
      })),
      { type: 'direct', tag: 'direct' },
    ],
    route: {
      rules: [
        { ip_cidr: SINGBOX_DIRECT_CIDRS, outbound: 'direct' },
        { domain_suffix: directSuffixes, outbound: 'direct' },
      ],
      final: 'proxy',
    },
  };
}

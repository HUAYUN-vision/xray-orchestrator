/** USDT networks accepted by payments-service. */
export const USDT_NETWORKS = ['ton', 'ethereum', 'tron'] as const;

export type UsdtNetwork = (typeof USDT_NETWORKS)[number];

export const USDT_NETWORK_LABEL: Record<UsdtNetwork, string> = {
  ton: 'TON',
  ethereum: 'Ethereum',
  tron: 'TRON',
};

export function isUsdtNetwork(value: string): value is UsdtNetwork {
  return (USDT_NETWORKS as readonly string[]).includes(value);
}

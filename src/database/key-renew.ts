const DAY_MS = 24 * 60 * 60 * 1000;

/** Fields a renewal reads from the key under the row lock. */
export interface RenewedKeyTerms {
  expiresAt: Date;
  trafficLimit: number | null;
  trafficUsed: number;
}

/**
 * Days are added to the expiry when it is still ahead, and to now when it is not.
 * Adding them to a past date would spend part of the purchase in the past (D43).
 */
export function renewedExpiresAt(current: Date, durationDays: number, now = Date.now()): Date {
  const base = Math.max(current.getTime(), now);
  return new Date(base + durationDays * DAY_MS);
}

/**
 * Traffic added by a renewal (D43).
 *
 * While the current term is still open, a limited package is added to whatever
 * remains, and `trafficUsed` stays: the node poll adds bytes to that counter.
 * An unlimited package clears the limit. A limited package bought onto an
 * unlimited key starts that limit from zero — keeping unlimited would let a
 * cheap plan stretch an unlimited term.
 *
 * A term that has already ended starts clean: the new limit, nothing used.
 * Leftover gigabytes from a finished term are not carried over.
 */
export function renewedTraffic(
  current: RenewedKeyTerms,
  tariffLimit: number | null,
  now = Date.now(),
): { trafficLimit: number | null; trafficUsed: number } {
  if (current.expiresAt.getTime() <= now) {
    return { trafficLimit: tariffLimit, trafficUsed: 0 };
  }
  if (tariffLimit == null) {
    return { trafficLimit: null, trafficUsed: current.trafficUsed };
  }
  if (current.trafficLimit == null) {
    return { trafficLimit: tariffLimit, trafficUsed: 0 };
  }
  return {
    trafficLimit: Math.max(current.trafficLimit, current.trafficUsed) + tariffLimit,
    trafficUsed: current.trafficUsed,
  };
}

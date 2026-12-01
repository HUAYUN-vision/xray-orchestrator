import { UserKeyStatus } from './enums';

/** Fields that decide whether a key may still be used. */
export interface KeyLiveFields {
  status: UserKeyStatus;
  expiresAt: Date;
  trafficLimit: number | null;
  trafficUsed?: number | null;
}

/**
 * A key works while it is active, its time has not run out, and a traffic limit
 * (when there is one) is not used up. The same rule is in the SQL of
 * `UserKeysRepository.findActive` / `findExpired`.
 */
export function keyIsLive(key: KeyLiveFields, now = Date.now()): boolean {
  if (key.status !== UserKeyStatus.Active) return false;
  if (key.expiresAt.getTime() <= now) return false;
  const limit = key.trafficLimit;
  if (limit != null && (key.trafficUsed ?? 0) >= limit) return false;
  return true;
}

package meridian.kernel.health;

/**
 * Survival Mode: the state Core is in, from what it can check. Each state says what still works:
 *   ONLINE            everything
 *   DEGRADED          one service is unhealthy and isolated (e.g. the mirror): the others go on
 *   STORAGE_CRITICAL  free space under the floor: no large writes, no space-hungry upkeep; small cards still accepted
 *   RECOVERY          the knowledge database or the ledger failed its integrity check: apps' writes wait, Core checks
 * (Core offline is the apps' view: they run standalone.)
 */
public enum State { ONLINE, DEGRADED, STORAGE_CRITICAL, RECOVERY }

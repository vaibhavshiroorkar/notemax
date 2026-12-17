import { messageOf } from "@/ui/format";

/**
 * True when a sync step failed because Drive could not be reached, not
 * because Drive answered. A network failure is worth trying again later;
 * an answer from Drive (a gone folder, no access) is not.
 */
export function isNetworkFailure(err: unknown, online: boolean): boolean {
  return !online || /Failed to fetch|NetworkError|network/i.test(messageOf(err));
}

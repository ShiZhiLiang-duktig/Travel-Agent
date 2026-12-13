import type { ItineraryView } from "./api";
import { replanTextExportBlock } from "./export-utils";

export type RouteVersion = "original" | "revised";
export type RevisionStatus = { post_pass?: boolean; need_approval?: boolean };

/** 地图、时间线与下载共享的版本选择。不可用的重规划永远不是当前路线。 */
export function resolveAiRouteVersion(
  original: ItineraryView | null,
  revised: ItineraryView | null,
  status: RevisionStatus | null,
  requested: RouteVersion,
) {
  const revisedBlock = revised
    ? replanTextExportBlock(revised, status ?? {})
    : "尚无重规划行程";
  const availableRevised = revised && !revisedBlock ? revised : null;
  if (availableRevised && (requested === "revised" || !original)) {
    return { version: "revised" as const, itinerary: availableRevised, revisedBlock };
  }
  return {
    version: original ? "original" as const : null,
    itinerary: original,
    revisedBlock,
  };
}

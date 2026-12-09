import type { IntercityLegs, ManualStop, TransportMode, TransportPlan } from "./api";

export function manualTransportEndpoints(ordered: Pick<ManualStop, "city">[]) {
  return {
    first: ordered[0]?.city?.trim() || "",
    last: ordered[ordered.length - 1]?.city?.trim() || "",
  };
}

/** 已完成的异步报价只能用于同一起点、终点和日期。 */
export const routeQuoteKey = (from: string, to: string, date: string) =>
  JSON.stringify([from, to, date]);

export function buildIntercityLegs(
  home: string,
  first: string,
  last: string,
  days: number,
  mode: TransportMode | undefined,
  outbound: TransportPlan | null,
  inbound: TransportPlan | null,
): IntercityLegs | undefined {
  if (!home || !first || !mode || outbound?.from !== home || outbound.to !== first) return undefined;
  const go = outbound.options.find((o) => o.mode === mode);
  if (!go) return undefined;
  const legs: IntercityLegs = {
    outbound: { mode, label: go.label, from: home, to: first, hours: go.hours, cost: go.cost, day: 1 },
  };
  if (last && last !== home) {
    const back = inbound?.from === last && inbound.to === home
      ? inbound.options.find((o) => o.mode === mode)
      : undefined;
    legs.inbound = {
      mode, label: back?.label ?? go.label, from: last, to: home, day: days,
      hours: back?.hours ?? null, cost: back?.cost ?? null,
    };
  }
  return legs;
}

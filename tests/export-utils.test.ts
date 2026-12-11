import assert from "node:assert/strict";
import { resolveObjectURL } from "node:buffer";
import { test } from "node:test";

import type { IntercityLegs, ItineraryItemView, ItineraryView, TransportPlan } from "../web/src/api.js";
import {
  exportItineraryIcs,
  exportItineraryText,
  formatItineraryText,
  replanTextExportBlock,
} from "../web/src/export-utils.js";
import { buildIntercityLegs, manualTransportEndpoints, routeQuoteKey } from "../web/src/intercity.js";

function stop(day: number, start: string, poi: string, is_backup = false): ItineraryItemView {
  return {
    day, start, end: "16:00", poi, is_backup,
    city: "苏州", walking_min: 12, stairs: 3, indoor: "indoor", cost: 40, source: "snapshot",
  };
}

function itinerary(...items: ItineraryItemView[]): ItineraryView {
  return { label: "测试", days: 3, total_cost: 120, items };
}

test("离线行程单按天和时间排序，跨月日期正确，不写入备选项", () => {
  const trip = itinerary(
    stop(2, "10:00", "苏州博物馆"),
    stop(1, "14:00", "平江路"),
    stop(1, "08:30", "拙政园"),
    stop(1, "09:00", "备用景点", true),
  );
  assert.equal(formatItineraryText(trip, "2026-12-31", "苏州家庭游"), [
    "苏州家庭游", "",
    "第 1 天 · 2026-12-31",
    "08:30–16:00  拙政园",
    "  步行 12 分钟 · 台阶 3 级 · 费用 ¥40",
    "14:00–16:00  平江路",
    "  步行 12 分钟 · 台阶 3 级 · 费用 ¥40", "",
    "第 2 天 · 2027-01-01",
    "10:00–16:00  苏州博物馆",
    "  步行 12 分钟 · 台阶 3 级 · 费用 ¥40", "",
  ].join("\r\n"));
  assert.equal(trip.items[0].day, 2);
});

test("无出行日期时不推断日期，空行程与仅有备用项时不导出", () => {
  assert.match(formatItineraryText(itinerary(stop(3, "10:00", "苏州博物馆")), "")!, /第 3 天\r\n/);
  assert.equal(formatItineraryText(itinerary(), ""), null);
  const backups = itinerary(stop(1, "10:00", "备用景点", true));
  assert.equal(formatItineraryText(backups, ""), null);
  assert.equal(exportItineraryText(backups, ""), false);
});

test("未定日期仍可下载 TXT；仅有效日期和正式站点生成跨年 ICS", async () => {
  const downloads: { filename: string; blob: Blob }[] = [];
  const anchor = {
    href: "", download: "",
    click() {
      const blob = resolveObjectURL(this.href);
      assert.ok(blob);
      downloads.push({ filename: this.download, blob });
    },
    remove() {},
  };
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      createElement: (tag: string) => { assert.equal(tag, "a"); return anchor; },
      body: { appendChild: (element: typeof anchor) => assert.equal(element, anchor) },
    },
  });
  try {
    const trip = itinerary(
      stop(1, "10:00", "拙政园"),
      stop(2, "11:00", "苏州博物馆"),
      stop(2, "12:00", "备用景点", true),
    );
    assert.equal(exportItineraryText(trip, "", "苏州/家庭游"), true);
    assert.equal(downloads[0].blob.type, "text/plain;charset=utf-8");
    assert.deepEqual([...new Uint8Array(await downloads[0].blob.slice(0, 3).arrayBuffer())], [239, 187, 191]);
    const txt = await downloads[0].blob.text();
    assert.match(txt, /拙政园/);
    assert.match(txt, /第 1 天\r\n/);
    assert.doesNotMatch(txt, /NaN|第 1 天 ·/);
    for (const invalid of ["", "2026-02-29", "2026-04-31", "2026-13-01", "2026-2-01"]) {
      assert.equal(exportItineraryIcs(trip, invalid, "苏州/家庭游"), "needs-date");
    }
    assert.equal(formatItineraryText(trip, "2026-02-29"), formatItineraryText(trip, ""));
    assert.equal(exportItineraryIcs(itinerary(), "2026-12-31"), "no-stops");
    assert.equal(exportItineraryIcs(itinerary(stop(1, "10:00", "备用景点", true)), "2026-12-31"), "no-stops");
    assert.deepEqual(downloads.map((d) => d.filename), ["苏州_家庭游.txt"]);
    assert.equal(exportItineraryIcs(trip, "2026-12-31", "苏州/家庭游"), "exported");
    assert.deepEqual(downloads.map((d) => d.filename), ["苏州_家庭游.txt", "苏州_家庭游.ics"]);
    assert.equal(downloads[1].blob.type, "text/calendar;charset=utf-8");
    const ics = await downloads[1].blob.text();
    assert.match(ics, /BEGIN:VCALENDAR/);
    assert.deepEqual(ics.match(/DTSTART:[0-9T]+/g), ["DTSTART:20261231T100000", "DTSTART:20270101T110000"]);
    assert.doesNotMatch(ics, /备用景点/);
  } finally {
    Reflect.deleteProperty(globalThis, "document");
  }
});

test("只允许导出约束通过、明确无需审批且有正式站点的重规划", () => {
  const valid = { post_pass: true, need_approval: false };
  const trip = itinerary(stop(1, "10:00", "室内替代点"));
  assert.equal(replanTextExportBlock(trip, valid), "");
  assert.match(replanTextExportBlock(trip, { ...valid, post_pass: false }), /未通过约束/);
  assert.match(replanTextExportBlock(trip, { ...valid, need_approval: true }), /待审批/);
  assert.match(replanTextExportBlock(trip, { post_pass: true }), /状态未确认/);
  assert.match(replanTextExportBlock(itinerary(stop(1, "10:00", "备用站点", true)), valid), /没有可下载/);
});

const train = { mode: "train" as const, label: "高铁", hours: 0.5, cost: 39 };
const roundTrip: IntercityLegs = {
  outbound: { ...train, from: "上海", to: "苏州", day: 1 },
  inbound: { ...train, from: "苏州", to: "上海", day: 1 },
};

test("同日往返：估算去程在景点前、返程在景点后，注明每人费用", () => {
  const trip = itinerary(stop(1, "10:00", "苏州博物馆"));
  const txt = formatItineraryText(trip, "2026-12-09", "苏州一日游", roundTrip);
  assert.equal(txt, [
    "苏州一日游", "", "第 1 天 · 2026-12-09",
    "去程（估算）：高铁 · 上海 → 苏州 · 约 0.5 小时 · ¥39/人",
    "10:00–16:00  苏州博物馆",
    "  步行 12 分钟 · 台阶 3 级 · 费用 ¥40",
    "返程（估算）：高铁 · 苏州 → 上海 · 约 0.5 小时 · ¥39/人", "",
  ].join("\r\n"));
  assert.equal(formatItineraryText(trip, "2026-12-09"), [
    "途稳行程", "", "第 1 天 · 2026-12-09",
    "10:00–16:00  苏州博物馆",
    "  步行 12 分钟 · 台阶 3 级 · 费用 ¥40", "",
  ].join("\r\n"));
});

test("首尾日没有景点时仍保留交通及各自日期", () => {
  const trip = itinerary(stop(2, "10:00", "苏州博物馆"));
  const txt = formatItineraryText(trip, "2026-12-30", "苏州三日游", {
    ...roundTrip, inbound: { ...roundTrip.inbound!, day: 3 },
  })!;
  assert.match(txt, /第 1 天 · 2026-12-30\r\n去程（估算）/);
  assert.match(txt, /第 2 天 · 2026-12-31\r\n10:00–16:00  苏州博物馆/);
  assert.match(txt, /第 3 天 · 2027-01-01\r\n返程（估算）/);
});

function quote(from: string, to: string, cost: number, hours: number): TransportPlan {
  return {
    from, to, distance_km: 100, recommended: "train", summary: "",
    options: [{ ...train, hours, cost, note: "" }],
    availability: {} as TransportPlan["availability"],
  };
}

test("手动路线不依赖 AI 城市，往返各用自己的报价", () => {
  const { first, last } = manualTransportEndpoints([{ city: " 苏州 " }, { city: "杭州" }]);
  const legs = buildIntercityLegs("上海", first, last, 3, "train",
    quote("上海", "苏州", 39, 0.5), quote("杭州", "上海", 76, 1.1));
  assert.equal(legs?.outbound.cost, 39);
  assert.equal(legs?.inbound?.cost, 76);
  assert.match(formatItineraryText(itinerary(stop(2, "10:00", "博物馆")), "", undefined, legs)!,
    /去程（估算）：高铁 · 上海 → 苏州 · 约 0.5 小时 · ¥39\/人[\s\S]+返程（估算）：高铁 · 杭州 → 上海 · 约 1.1 小时 · ¥76\/人/);
});

test("路线重排、日期变更或缺少回程报价时不复用旧估算", () => {
  const go = quote("上海", "苏州", 39, 0.5);
  const oldBack = quote("杭州", "上海", 76, 1.1);
  const legs = buildIntercityLegs("上海", "苏州", "南京", 3, "train", go, oldBack);
  assert.equal(legs?.inbound?.cost, null);
  assert.match(formatItineraryText(itinerary(stop(1, "10:00", "博物馆")), "", undefined, legs)!,
    /返程：南京 → 上海 · 暂无估算/);
  assert.equal(buildIntercityLegs("上海", "杭州", "苏州", 3, "train", go, oldBack), undefined);
  assert.notEqual(routeQuoteKey("杭州", "上海", "2026-12-10"), routeQuoteKey("杭州", "上海", "2026-12-11"));
  assert.notEqual(routeQuoteKey("杭州", "上海", "2026-12-10"), routeQuoteKey("南京", "上海", "2026-12-10"));
  assert.deepEqual(manualTransportEndpoints([{ city: "苏州" }, {}, {}]), { first: "苏州", last: "" });
});

const router = require("express").Router();
const { success, ApiError } = require("../utils/response");
const { localDate, isDate } = require("../utils/date");
const { day, snapshot } = require("../utils/ledger");
const { withStatus } = require("../utils/coupon");

// 按本地日历生成完整日期轴。没有数据的日子也返回零，图表才不会把空白日期连在一起。
function timeline(start, end) {
  if (!isDate(start) || !isDate(end) || start > end)
    throw new ApiError(400, "開始日と終了日を確認してください。");
  const result = new Map();
  const current = new Date(start + "T12:00:00");
  while (localDate(current) <= end) {
    if (result.size >= 366)
      throw new ApiError(400, "一度に集計できる期間は366日間までです。");
    result.set(localDate(current), {
      date: localDate(current),
      claimed: 0,
      used: 0,
    });
    current.setDate(current.getDate() + 1);
  }
  return result;
}
function summary() {
  return { claimed: 0, used: 0, saving: 0, gmv: 0 };
}
function count(row, result) {
  result.claimed++;
  if (row.usedAt) {
    result.used++;
    // 日元直接用整数累加，避免显示时舍入和预算金额不一致。
    result.saving += row.order.saving;
    result.gmv += row.order.paid;
  }
}
function finish(result) {
  return {
    ...result,
    rate: result.claimed
      ? Number(((100 * result.used) / result.claimed).toFixed(2))
      : 0,
  };
}

router.use((req, res, next) => {
  res.locals.store = snapshot(req.app.locals.db);
  next();
});
router.use("/campaigns", require("./campaign"));
router.use("/user-coupons", require("./user-coupon"));
router.use("/coupon-center", require("./center"));

router.get("/reports/coupons/:id", (req, res) => {
  const { visible, index } = res.locals.store;
  const coupon = index.get(req.params.id);
  if (!coupon)
    throw new ApiError(
      404,
      "クーポンが見つかりません。削除された可能性があります。",
    );
  const start = new Date();
  start.setDate(start.getDate() - (req.query.days === "30" ? 29 : 6));
  const days = timeline(localDate(start), localDate());
  const totals = summary();
  const logs = [
    ...(coupon.history || [
      {
        action: "クーポンを作成",
        operator: "デモシステム",
        reason: "初期データ",
        at: coupon.createdAt,
      },
    ]),
  ];
  // 详情页按真实事件发生日绘图。今天核销的券可能是昨天领取的。
  for (const r of visible) {
    if (r.couponId !== coupon.id) continue;
    count(r, totals);
    const claimed = days.get(day(r.claimedAt));
    if (claimed) claimed.claimed++;
    const used = r.usedAt && days.get(day(r.usedAt));
    if (used) used.used++;
    for (const entry of r.logs || [])
      logs.push({ ...entry, reason: r.userId + " · " + entry.reason });
  }
  logs.sort((a, b) => b.at.localeCompare(a.at));
  success(res, {
    // 只能展示发布中的规则，不能把尚未生效的草稿显示给客服。
    placement: req.app.locals.db.center
      .read()[0]
      ?.published.items.find((i) => i.couponId === coupon.id),
    coupon: withStatus(coupon),
    summary: finish(totals),
    days: [...days.values()],
    logs,
  });
});

router.get("/analytics", (req, res) => {
  const { start, end, campaignId = "" } = req.query;
  const days = timeline(start, end);
  if (campaignId && !res.locals.store.byCampaign.has(campaignId))
    throw new ApiError(400, "キャンペーンが見つかりません。");
  const { rows, index, coupons } = res.locals.store;
  const totals = summary();
  const channels = new Map(),
    items = new Map();
  const people = new Set(),
    ordered = new Set(),
    paid = new Set();
  // 被删除的模板没有可访问的详情页，但当时发生的核销仍需计入活动报表。
  function add(id) {
    if (!items.has(id)) {
      const coupon = index.get(id);
      items.set(id, {
        id,
        name: coupon?.name ?? "削除済み · " + id,
        deleted: !coupon,
        ...summary(),
      });
    }
    return items.get(id);
  }
  for (const c of coupons)
    if (!campaignId || campaignId === c.campaignId) add(c.id);
  // 活动分析采用领取批次口径。某日的核销量表示这一天领到的券中，截至目前已核销多少张。
  // 直接统计同一批记录，防止把昨天领的券计入今天的分子而导致核销率超过 100%。
  for (const r of rows) {
    if (campaignId && r.campaignId !== campaignId) continue;
    const point = days.get(day(r.claimedAt));
    if (!point) continue;
    point.claimed++;
    if (r.usedAt) point.used++;
    count(r, totals);
    count(r, add(r.couponId));
    channels.set(r.source, (channels.get(r.source) || 0) + 1);
    people.add(r.userId);
    if (r.order) ordered.add(r.userId);
    if (r.usedAt) paid.add(r.userId);
  }
  // 演示项目没有接入 App 埋点。曝光、访问仅按领券人数模拟，界面明确标注。
  // 领取、下单和支付三步均按真实模拟记录中的用户 ID 去重。
  const funnel = [
    Math.ceil(people.size * 3.2),
    Math.ceil(people.size * 1.76),
    people.size,
    ordered.size,
    paid.size,
  ];
  success(res, {
    summary: { ...finish(totals), people: people.size },
    days: [...days.values()],
    channels: Array.from(channels, ([name, value]) => ({ name, value })),
    funnel,
    items: [...items.values()]
      .map(finish)
      .sort((a, b) => b.claimed - a.claimed),
  });
});
module.exports = router;

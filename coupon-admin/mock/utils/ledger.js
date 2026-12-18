const { randomUUID } = require("node:crypto");
const { localDate } = require("./date");
const { ApiError } = require("./response");
const { withStatus } = require("./coupon");
const { campaignOf, summarize, checkIssue } = require("./campaign");

// 为本地演示构造稳定的用户目录。服务端支持手机号检索，列表只返回脱敏手机号。
const customers = Array.from({ length: 6000 }, (_, i) => ({
  id: "U" + (10001 + i),
  phone: "0900000" + String(i + 1).padStart(4, "0"),
  group: i % 3 === 0 ? "new" : i % 3 === 1 ? "member" : "regular",
}));
const byId = new Map(customers.map((u) => [u.id, u]));
function customer(id) {
  const user = byId.get(id);
  if (!user)
    throw new ApiError(
      400,
      "ユーザーが見つかりません。U10001〜U16000を入力してください。",
    );
  return user;
}
function mask(user) {
  return user.phone.slice(0, 3) + "-****-" + user.phone.slice(-4);
}
function day(iso) {
  return localDate(new Date(iso));
}
function log(action, operator, reason = "") {
  return { action, operator, reason, at: new Date().toISOString() };
}

// 所有金额均为整数日元。折扣按减免比例计算，不满 1 日元的部分舍去。
// 下单时保存金额快照，后续修改模板不会改变已下单的优惠额。
function order(c, n, at) {
  const gross =
    Math.max(c.minimum, c.type === "cash" ? c.value : 0) + 390 + (n % 2200);
  const saving =
    c.type === "cash"
      ? c.value
      : c.type === "shipping"
        ? 500
        : Math.floor((gross * c.value) / 100);
  return {
    id: "OD" + n,
    gross: c.type === "shipping" ? gross + saving : gross,
    saving,
    paid: c.type === "shipping" ? gross : gross - saving,
    createdAt: at,
  };
}
function issue(c, userId, source, entry) {
  return {
    id: "UC" + randomUUID(),
    userId,
    couponId: c.id,
    campaignId: campaignOf(c),
    source,
    claimedAt: entry.at,
    expires: c.endDate,
    logs: [entry],
  };
}

// 首次启动时，将旧版本的领取/核销总数展开成逐张可查询的记录。固定算法生成
// 同一批示例用户、渠道和订单，只在首次建表时运行，后续重启不再重新发券。
function seedLedger(coupons) {
  const rows = [];
  const channels = [
    "クーポンセンター",
    "商品詳細",
    "ホームのおすすめ",
    "クーポンセンター",
    "新規登録",
    "サポート発行",
    "クーポンセンター",
    "ホームのおすすめ",
  ];
  for (const [k, c] of coupons.entries()) {
    const end = Math.min(
      Date.now(),
      new Date(c.endDate + "T23:59:59").getTime(),
    );
    const start = Math.min(end, new Date(c.startDate + "T00:00:00").getTime());
    for (let i = 0; i < c.claimed; i++) {
      const n = rows.length + 100001;
      const factor = (Math.sin(n * 13.37) * 1375.9) % 1;
      const t = start + Math.abs(factor) * (end - start);
      const at = new Date(t).toISOString();
      const row = {
        id: "UC" + n,
        couponId: c.id,
        userId: customers[(i + 401 + k * 211) % customers.length].id,
        source: channels[n % channels.length],
        campaignId: campaignOf(c),
        claimedAt: at,
        expires: c.endDate,
      };
      if (i < c.used || (i % 9 === 0 && c.endDate >= localDate())) {
        const ordered = new Date(
          t + Math.min(end - t, (n % 27) * 3600000) * 0.6,
        ).toISOString();
        row.order = order(c, n, ordered);
        if (i < c.used)
          row.usedAt = new Date(
            new Date(ordered).getTime() * 0.9 + end * 0.1,
          ).toISOString();
      } else if (i % 19 === 3) {
        row.voided = true;
        row.logs = [
          { action: "無効化", operator: "管理者", at, reason: "重複発行" },
        ];
      }
      rows.push(row);
    }
  }
  return rows.sort((a, b) => b.claimedAt.localeCompare(a.claimedAt));
}
function statusOf(row, today) {
  if (row.usedAt) return "used";
  if (row.voided) return "void";
  if (row.expires < today) return "expired";
  return row.order ? "locked" : "unused";
}

// 以领取记录为唯一计数依据。作废不抹去已发生的发放，补发占用新库存。
// 查询模板、详情和报表时都采用同一个口径，避免分别维护多处数字。
function snapshot(db) {
  const coupons = db.coupons.read();
  const index = new Map();
  for (const c of coupons) {
    c.history ??= [
      {
        action: "クーポンを作成",
        operator: c.creator || "デモシステム",
        at: c.createdAt,
        reason: "初期データ",
      },
    ];
    c.claimed = 0;
    c.used = 0;
    c.campaignId = campaignOf(c);
    index.set(c.id, c);
  }
  const rows = db.ledger.read();
  const visible = rows.filter((r) => {
    const c = index.get(r.couponId);
    if (!c) return false;
    c.claimed++;
    if (r.usedAt) c.used++;
    return true;
  });
  const campaigns = db.campaigns.read();
  // 删除模板会让它从当前优惠券列表消失，但不会退回历史订单已经花掉的活动预算。
  const byCampaign = summarize(campaigns, coupons, rows);
  return { coupons, index, rows, visible, campaigns, byCampaign };
}
function available(store, id, user, channel) {
  const c = store.index.get(id);
  if (!c) throw new ApiError(404, "クーポンが見つかりません。");
  if (withStatus(c).status !== "active")
    throw new ApiError(409, "有効期間内のクーポンのみ発行できます。");
  if (c.claimed >= c.total)
    throw new ApiError(409, "クーポンの残数が不足しています。");
  checkIssue(store.byCampaign.get(c.campaignId), user, channel);
  return c;
}

module.exports = {
  customers,
  customer,
  mask,
  day,
  log,
  order,
  issue,
  seedLedger,
  statusOf,
  snapshot,
  available,
};

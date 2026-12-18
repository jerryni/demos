const { randomUUID } = require("node:crypto");
const { ApiError } = require("./response");
const { isDate, localDate } = require("./date");
const presets = require("../data/campaigns.json");

// 旧模板可能只有编号。这个兼容逻辑也用于第一次生成用户券记录。
// 空字符串表示运营主动解除关联，不能按旧编号再把它分配回原活动。
function campaignOf(coupon) {
  if (typeof coupon.campaignId === "string") return coupon.campaignId;
  if (["CP1001", "CP1003", "CP1006", "CP1011"].includes(coupon.id))
    return "winter";
  if (["CP1002", "CP1004"].includes(coupon.id)) return "welcome";
  if (["CP1005", "CP1007", "CP1010"].includes(coupon.id)) return "member";
  return "daily";
}
const channels = ["クーポンセンター", "サポート発行"];
const audiences = ["all", "new", "member", "regular"];

// campaigns.json 只负责提供初始 ID 和名称。运行时的增删改保存在独立文件，
// 这样旧订单的 campaignId 不变，自动化测试也能用各自的临时目录。
function seedCampaigns(coupons) {
  const budgets = {
    winter: 1200000,
    welcome: 1600000,
    member: 1000000,
    daily: 1800000,
  };
  const descriptions = {
    winter:
      "冬物の買い替えに合わせて、週末や年末に使えるクーポンを配布します。",
    welcome: "初回限定の割引と送料無料特典で、初めてのお買い物を後押しします。",
    member: "会員限定の割引とリピーター向けの特典を提供します。",
    daily: "普段のお買い物に使える割引や送料無料の特典を提供します。",
  };
  const today = localDate();
  const later = new Date();
  later.setDate(later.getDate() + 30);
  return presets.map((p) => {
    const linked = coupons.filter((c) => campaignOf(c) === p.id);
    const startDate = [today, ...linked.map((c) => c.startDate)].sort()[0];
    const endDate = [localDate(later), ...linked.map((c) => c.endDate)]
      .sort()
      .pop();
    return {
      ...p,
      startDate,
      endDate,
      budget: budgets[p.id] || 100000,
      scope: "all",
      channels,
      description: descriptions[p.id] || "",
      state: "online",
      creator: "デモシステム",
      updatedAt: new Date().toISOString(),
      version: 1,
    };
  });
}

// state 是管理员的操作，status 是结合本机日历计算出的展示状态。
// 例如提前上线明天的活动，今天为「未开始」，到达开始日后自动变成「进行中」。
function statusOf(c, today = localDate()) {
  if (c.state !== "online") return c.state;
  if (c.endDate < today) return "ended";
  if (c.startDate > today) return "scheduled";
  return "active";
}

// 历史业绩按用户券上的活动编号统计，关联模板按当前归属统计。
// 成交时使用订单快照中的金额，按日元累加，避免修改模板后历史预算跟着变化。
function summarize(campaigns, coupons, rows) {
  const today = localDate();
  const byId = new Map(
    campaigns.map((c) => [
      c.id,
      {
        ...c,
        status: statusOf(c, today),
        couponIds: [],
        claimed: 0,
        used: 0,
        spent: 0,
        gmv: 0,
      },
    ]),
  );
  for (const c of coupons) byId.get(c.campaignId)?.couponIds.push(c.id);
  for (const row of rows) {
    const campaign = byId.get(row.campaignId);
    if (!campaign) continue;
    campaign.claimed++;
    // 时间戳由 toISOString 生成，可以直接比较。活动改期也要能查到改期之前领过的券。
    if (!campaign.firstClaimAt || row.claimedAt < campaign.firstClaimAt)
      campaign.firstClaimAt = row.claimedAt;
    if (row.usedAt) {
      campaign.used++;
      campaign.spent += row.order.saving;
      campaign.gmv += row.order.paid;
    }
  }
  for (const c of byId.values()) {
    if (c.firstClaimAt) {
      c.firstClaimDate = localDate(new Date(c.firstClaimAt));
      delete c.firstClaimAt;
    }
  }
  return byId;
}

function validate(input, store, previous) {
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  if (!name || name.length > 40)
    throw new ApiError(400, "キャンペーン名を40文字以内で入力してください。");
  if (
    store.campaigns.some(
      (c) =>
        c.id !== previous?.id && c.name.toLowerCase() === name.toLowerCase(),
    )
  )
    throw new ApiError(409, "このキャンペーン名はすでに使用されています。");
  const {
    startDate,
    endDate,
    scope,
    budget,
    description = "",
    couponIds = [],
  } = input;
  if (!isDate(startDate) || !isDate(endDate) || startDate > endDate)
    throw new ApiError(400, "開始日と終了日を確認してください。");
  if (!Number.isInteger(budget) || budget <= 0 || budget > 100000000)
    throw new ApiError(400, "予算は1円から1億円までの整数で入力してください。");
  if (
    !audiences.includes(scope) ||
    !Array.isArray(input.channels) ||
    !input.channels.length ||
    input.channels.some((s) => !channels.includes(s))
  )
    throw new ApiError(
      400,
      "対象者と配布経路を選択してください。配布経路は1つ以上必要です。",
    );
  if (typeof description !== "string" || description.length > 300)
    throw new ApiError(400, "説明は300文字以内で入力してください。");
  if (
    !Array.isArray(couponIds) ||
    new Set(couponIds).size !== couponIds.length ||
    couponIds.some((id) => !store.index.has(id))
  )
    throw new ApiError(
      400,
      "クーポンが重複しているか、削除されています。選び直してください。",
    );
  const state = input.state ?? previous?.state ?? "draft";
  if (
    !["draft", "online", "offline"].includes(state) ||
    (previous && previous.state !== "draft" && state === "draft")
  )
    throw new ApiError(400, "キャンペーンのステータスが正しくありません。");
  if (
    state === "online" &&
    endDate < localDate() &&
    (!previous || previous.state !== "online" || previous.endDate !== endDate)
  )
    throw new ApiError(
      400,
      "終了日を過ぎています。期間を変更してから公開してください。",
    );
  return {
    id:
      previous?.id ||
      "MK" + randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase(),
    name,
    startDate,
    endDate,
    budget,
    description: description.trim(),
    scope,
    channels: [...new Set(input.channels)],
    state,
  };
}

// 领券中心和客服共用同一层活动校验，直接调用接口也必须满足条件。
// 预算是已核销的优惠金额，达到预算即停止新发放，已领券的支付与核销仍然有效。
function checkIssue(c, user, channel) {
  if (!c) throw new ApiError(409, "クーポンにキャンペーンを設定してください。");
  if (c.status !== "active")
    throw new ApiError(
      409,
      "キャンペーン期間外または停止中のため発行できません。",
    );
  if (c.spent >= c.budget)
    throw new ApiError(
      409,
      "予算の上限に達したため、新規発行を停止しています。",
    );
  if (!c.channels.includes(channel))
    throw new ApiError(409, "この配布経路はキャンペーンの対象外です。");
  if (c.scope !== "all" && c.scope !== user.group)
    throw new ApiError(409, "このユーザーはキャンペーンの対象外です。");
}

module.exports = {
  seedCampaigns,
  campaignOf,
  statusOf,
  summarize,
  validate,
  checkIssue,
};

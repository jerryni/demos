const { ApiError } = require("./response");
const { isDate, localDate } = require("./date");

const types = ["cash", "discount", "shipping"];
const statuses = ["active", "scheduled", "expired", "paused"];

// 只保存启用开关和起止日期。每次读取时算出最新状态，跨天后无需手工修改 JSON。
// 统一格式 YYYY-MM-DD 的字符串可以按字典顺序比较，开始日、结束日当天都可使用。
function withStatus(coupon) {
  const today = localDate();
  let status = "active";
  if (!coupon.enabled) status = "paused";
  else if (coupon.endDate < today) status = "expired";
  else if (coupon.startDate > today) status = "scheduled";
  return { ...coupon, status };
}

// GET /api/coupons 和导出接口共用同一套筛选逻辑，避免页面有 10 条而导出 12 条。
// req.query 中的字段来自 URL，例如 ?keyword=新人&type=cash&status=active。
function filterCoupons(rows, query) {
  const { keyword = "", type = "all", status = "all" } = query;
  if (
    typeof keyword !== "string" ||
    (type !== "all" && !types.includes(type)) ||
    (status !== "all" && !statuses.includes(status))
  ) {
    throw new ApiError(
      400,
      "キーワード、クーポンの種類、ステータスを確認してください。",
    );
  }
  const term = keyword.normalize("NFKC").trim().toLowerCase();
  return rows
    .map(withStatus)
    .filter(
      (row) =>
        (status === "all" || row.status === status) &&
        (type === "all" || row.type === type) &&
        (row.name.normalize("NFKC").toLowerCase().includes(term) ||
          row.code.toLowerCase().includes(term)),
    );
}

function statistics(rows) {
  const result = {
    total: rows.length,
    claimed: 0,
    used: 0,
    byType: { cash: 0, discount: 0, shipping: 0 },
    byStatus: { active: 0, scheduled: 0, expired: 0, paused: 0 },
  };
  for (const row of rows) {
    result.byType[row.type]++;
    result.byStatus[withStatus(row).status]++;
    result.claimed += row.claimed;
    result.used += row.used;
  }
  return result;
}

// 表单校验能及时提示用户，服务端仍需独立校验。直接发送 HTTP 请求也能绕过表单。
// 修改请求中的历史领取数和核销数不可信，previous 来自服务器自己的数据文件。
function validateCoupon(body, rows, campaigns, previous) {
  const input = body || {};
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const code =
    typeof input.code === "string" ? input.code.trim().toUpperCase() : "";
  const {
    type,
    minimum,
    total,
    startDate,
    endDate,
    enabled,
    description = "",
  } = input;
  const value = type === "shipping" ? 0 : input.value;

  if (!name || name.length > 30 || !/^[A-Z0-9_-]{3,24}$/.test(code)) {
    throw new ApiError(400, "クーポン名とコードを正しく入力してください。");
  }
  if (
    rows.some(
      (row) => row.id !== previous?.id && row.code.toUpperCase() === code,
    )
  ) {
    throw new ApiError(409, "このクーポンコードはすでに使用されています。");
  }
  if (
    !types.includes(type) ||
    typeof enabled !== "boolean" ||
    typeof description !== "string" ||
    description.length > 200
  ) {
    throw new ApiError(
      400,
      "クーポンの種類、有効設定、利用条件を確認してください。",
    );
  }
  if (!isDate(startDate) || !isDate(endDate) || startDate > endDate) {
    throw new ApiError(
      400,
      "日付が正しくないか、終了日が開始日より前になっています。",
    );
  }
  if (
    !Number.isInteger(total) ||
    total < Math.max(1, previous?.claimed ?? 0) ||
    total > 10000000
  ) {
    throw new ApiError(
      400,
      "発行上限は1〜10,000,000枚の整数で、取得済みの枚数以上にしてください。",
    );
  }
  if (
    !Number.isInteger(minimum) ||
    minimum < 0 ||
    minimum > 999999 ||
    !Number.isFinite(value)
  ) {
    throw new ApiError(
      400,
      "割引額と最低購入金額は円単位の整数で入力してください。",
    );
  }
  if (
    type === "cash" &&
    (!Number.isInteger(value) ||
      value < 1 ||
      value > 999999 ||
      (minimum > 0 && minimum < value))
  ) {
    throw new ApiError(
      400,
      "割引額は1〜999,999円、最低購入金額は0円または割引額以上にしてください。",
    );
  }
  if (
    type === "discount" &&
    (!Number.isInteger(value) || value < 1 || value > 99)
  ) {
    throw new ApiError(400, "割引率は1〜99%の整数で入力してください。");
  }

  const campaignId =
    input.campaignId ??
    previous?.campaignId ??
    (campaigns.has("daily") ? "daily" : "");
  if (campaignId !== "" && !campaigns.has(campaignId)) {
    throw new ApiError(400, "有効なキャンペーンを選択してください。");
  }
  // 只取表单可修改的字段。id、createdAt、claimed、used 均由服务器管理。
  return {
    campaignId,
    name,
    code,
    type,
    value,
    minimum,
    total,
    startDate,
    endDate,
    enabled,
    description,
  };
}

module.exports = { withStatus, filterCoupons, statistics, validateCoupon };

const router = require("express").Router();
const { success, ApiError } = require("../utils/response");
const { localDate, isDate } = require("../utils/date");

const { customer, day, log, issue, available } = require("../utils/ledger");

function read(req, res) {
  const { index } = res.locals.store;
  const [config] = req.app.locals.db.center.read();
  if (!config)
    throw new ApiError(
      500,
      "クーポンセンターの設定がありません。設定ファイルを確認してください。",
    );
  // 删除模板后，过期的投放引用不会出现在手机端。
  for (const copy of [config.draft, config.published])
    copy.items = copy.items.filter((i) => index.has(i.couponId));
  return config;
}
function validate(input, index) {
  const invalid = () => {
    throw new ApiError(
      400,
      "タイトル、カテゴリ、掲載期間、画像、取得上限を確認してください。",
    );
  };
  const text = (v, n) => typeof v === "string" && v.trim() && v.length <= n;
  if (
    !text(input?.title, 24) ||
    typeof input.subtitle !== "string" ||
    input.subtitle.length > 60 ||
    typeof input.banner !== "string" ||
    (input.banner &&
      (!/^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/.test(input.banner) ||
        input.banner.length > 720000)) ||
    !Array.isArray(input.categories) ||
    !input.categories.length ||
    input.categories.some((t) => !text(t, 10) || t === "すべて") ||
    new Set(input.categories).size !== input.categories.length ||
    !Array.isArray(input.items)
  )
    invalid();
  const seen = new Set();
  const items = input.items.map((item) => {
    if (
      !item ||
      !index.has(item.couponId) ||
      seen.has(item.couponId) ||
      !input.categories.includes(item.category) ||
      !["all", "new", "member"].includes(item.scope) ||
      typeof item.online !== "boolean" ||
      !isDate(item.start) ||
      !isDate(item.end) ||
      item.start > item.end ||
      !Number.isInteger(item.limit) ||
      item.limit < 1 ||
      item.limit > 999 ||
      !Number.isInteger(item.daily) ||
      item.daily < 1 ||
      item.daily > item.limit
    )
      invalid();
    seen.add(item.couponId);
    const { couponId, category, scope, online, start, end, limit, daily } =
      item;
    return { couponId, category, scope, online, start, end, limit, daily };
  });
  return {
    title: input.title.trim(),
    subtitle: input.subtitle,
    banner: input.banner,
    categories: input.categories,
    items,
  };
}
// 预览与服务端校验共用同一组计数，避免重新打开页面后按钮恢复为「领取」。
function countsFor(rows, userId, couponId) {
  const today = localDate();
  let total = 0,
    daily = 0;
  for (const r of rows) {
    if (
      r.source !== "クーポンセンター" ||
      r.userId !== userId ||
      r.couponId !== couponId
    )
      continue;
    total++;
    if (day(r.claimedAt) === today) daily++;
  }
  return { total, daily };
}
function preview(req, res, config) {
  // 只返回三位模拟用户的聚合值，避免将全量领券明细传到预览端。
  const counts = {};
  for (const userId of ["U10001", "U10002", "U10003"]) {
    for (const i of config.published.items)
      counts[userId + "-" + i.couponId] = countsFor(
        res.locals.store.rows,
        userId,
        i.couponId,
      );
  }
  success(res, { ...config, counts });
}
router.get("/", (req, res) => preview(req, res, read(req, res)));
router.put("/:action", (req, res) => {
  const config = read(req, res);
  if (!["draft", "publish"].includes(req.params.action))
    throw new ApiError(404, "指定された操作はありません。");
  if (req.body?.version !== config.version)
    throw new ApiError(
      409,
      "設定が更新されました。再読み込みしてから編集してください。",
    );
  config.draft = validate(req.body?.config, res.locals.store.index);
  if (req.params.action === "publish") {
    config.published = config.draft;
    config.publishedAt = new Date().toISOString();
  }
  config.version++;
  req.app.locals.db.center.write([config]);
  preview(req, res, config);
});

// 手机预览的领取按钮只消费已发布版本。前端即使绕过禁用态也不能超领。
router.post("/claim", (req, res) => {
  const config = read(req, res);
  const { rows } = res.locals.store;
  const user = customer(req.body?.userId);
  const coupon = available(
    res.locals.store,
    req.body?.couponId,
    user,
    "クーポンセンター",
  );
  const item = config.published.items.find((i) => i.couponId === coupon.id);
  const today = localDate();
  if (!item?.online || item.start > today || item.end < today)
    throw new ApiError(409, "このクーポンは現在掲載されていません。");
  if (item.scope !== "all" && item.scope !== user.group)
    throw new ApiError(409, "このユーザーは配布対象外です。");
  const issued = countsFor(rows, user.id, coupon.id);
  if (issued.total >= item.limit || issued.daily >= item.daily)
    throw new ApiError(409, "取得上限に達しました。");
  const row = issue(
    coupon,
    user.id,
    "クーポンセンター",
    log("クーポンセンターで取得", user.id),
  );
  req.app.locals.db.ledger.write([row, ...rows]);
  success(res, {
    id: row.id,
    claimed: coupon.claimed + 1,
    counts: { total: issued.total + 1, daily: issued.daily + 1 },
  });
});
module.exports = router;

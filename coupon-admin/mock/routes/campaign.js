const router = require("express").Router();
const { ApiError, success } = require("../utils/response");
const { validate, summarize, statusOf } = require("../utils/campaign");
const { log } = require("../utils/ledger");
const { withStatus } = require("../utils/coupon");

// /api 路由已完成登录鉴权和数据读取。活动列表、优惠券表单和活动分析共用此接口。
router.get("/", (req, res) =>
  success(res, [...res.locals.store.byCampaign.values()]),
);
router.param("id", (req, res, next, id) => {
  const found = res.locals.store.byCampaign.get(id);
  if (!found)
    throw new ApiError(
      404,
      "キャンペーンが見つかりません。削除された可能性があります。",
    );
  res.locals.item = found;
  next();
});
router.get("/:id", (req, res) => {
  const item = res.locals.item;
  const coupons = item.couponIds.map((id) =>
    withStatus(res.locals.store.index.get(id)),
  );
  success(res, { ...item, coupons });
});

// version 用来识别另一位管理员已经保存的修改，避免用旧表单覆盖最新状态。
function checkVersion(input, item) {
  if (input?.version !== item.version)
    throw new ApiError(
      409,
      "別の画面で更新されました。ページを再読み込みしてください。",
    );
}

function save(req, res) {
  const store = res.locals.store;
  const current = res.locals.item;
  const previous = store.campaigns.find((c) => c.id === current?.id);
  if (previous) checkVersion(req.body, previous);
  const data = validate(req.body, store, previous);
  const editor = res.locals.user.displayName;
  const next = {
    ...data,
    version: (previous?.version || 0) + 1,
    creator: previous?.creator || editor,
    editor,
    updatedAt: new Date().toISOString(),
  };
  const selected = new Set(req.body.couponIds ?? current?.couponIds ?? []);

  // 前端提交加载表单时每张券的归属，服务端只校验本次要调整的券。用户在表单上看到的归属和实际不一致时，整次操作取消。
  // 所有检查只在请求内的对象上操作，校验通过后才写盘，历史领取记录始终不改动。
  const affected = new Set();
  for (const coupon of store.coupons) {
    const old = coupon.campaignId;
    const target = selected.has(coupon.id)
      ? data.id
      : old === data.id
        ? ""
        : old;
    if (target === old) continue;
    if (req.body.owners && req.body.owners[coupon.id] !== old)
      throw new ApiError(
        409,
        "クーポンの紐付けが変更されました。再読み込みして選び直してください。",
      );
    if (old) affected.add(old);
    coupon.campaignId = target;
    coupon.history.unshift(
      log(
        "キャンペーンの変更",
        editor,
        (store.byCampaign.get(old)?.name || "未設定") +
          " → " +
          (target ? data.name : "未設定"),
      ),
    );
  }
  const updated = store.campaigns.map((c) => {
    if (c.id === next.id) return next;
    if (affected.has(c.id))
      return {
        ...c,
        version: c.version + 1,
        editor,
        updatedAt: next.updatedAt,
      };
    return c;
  });
  if (!previous) updated.unshift(next);
  const changed =
    selected.size !== (current?.couponIds.length || 0) ||
    !!current?.couponIds.some((id) => !selected.has(id));
  req.app.locals.db.saveCampaigns(updated, changed ? store.coupons : undefined);
  success(res, summarize(updated, store.coupons, store.rows).get(next.id));
}
router.post("/", save);
router.put("/:id", save);

// 单独上下线时不需要把整张配置表单传回来，避免误覆盖规则或优惠券关联。
router.patch("/:id/status", (req, res) => {
  const item = res.locals.item;
  checkVersion(req.body, item);
  const state = req.body.state;
  if (
    !["online", "offline"].includes(state) ||
    (state === "offline" && item.state !== "online") ||
    (state === "online" && item.state === "online")
  )
    throw new ApiError(409, "現在のステータスでは操作できません。");
  const store = res.locals.store;
  const record = store.campaigns.find((c) => c.id === item.id);
  record.state = state;
  if (statusOf(record) === "ended")
    throw new ApiError(400, "終了日を変更してください。");
  record.version++;
  record.editor = res.locals.user.displayName;
  record.updatedAt = new Date().toISOString();
  req.app.locals.db.campaigns.write(store.campaigns);
  success(res, { ...item, ...record, status: statusOf(record) });
});

router.delete("/:id", (req, res) => {
  const item = res.locals.item;
  const { campaigns, rows } = res.locals.store;
  checkVersion({ version: Number(req.query.version) }, item);
  if (item.state === "online" && item.status !== "ended")
    throw new ApiError(409, "先にキャンペーンを停止してください。");
  if (item.couponIds.length)
    throw new ApiError(
      409,
      "先にキャンペーンの設定でクーポンの紐付けを解除してください。",
    );
  if (rows.some((r) => r.campaignId === item.id))
    throw new ApiError(409, "取得履歴のあるキャンペーンは削除できません。");
  req.app.locals.db.campaigns.write(campaigns.filter((c) => c.id !== item.id));
  success(res);
});
module.exports = router;

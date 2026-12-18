const router = require("express").Router();
const { success, ApiError } = require("../utils/response");
const { localDate, isDate } = require("../utils/date");
const {
  customer,
  mask,
  day,
  log,
  order,
  issue,
  statusOf,
  available,
} = require("../utils/ledger");

// 关联用户、模板和订单。列表只把当前页传给 Angular，手机号在发送前脱敏。
function present(row, index, today) {
  return {
    ...row,
    phone: mask(customer(row.userId)),
    name: index.get(row.couponId).name,
    status: statusOf(row, today),
  };
}
router.get("/", (req, res) => {
  const { visible, index } = res.locals.store;
  const {
    user = "",
    coupon = "",
    couponId = "",
    status = "",
    source = "",
    start = "",
    end = "",
  } = req.query;
  const pageSize = Number(req.query.pageSize || 10);
  const requested = Number(req.query.page || 1);
  if (
    [user, coupon, couponId, status, source, start, end].some(
      (v) => typeof v !== "string",
    ) ||
    (start && !isDate(start)) ||
    (end && !isDate(end)) ||
    (start && end && start > end) ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 100 ||
    !Number.isSafeInteger(requested) ||
    requested < 1
  )
    throw new ApiError(400, "日付、ページ番号、表示件数を確認してください。");
  const today = localDate();
  const counts = { all: 0, unused: 0, used: 0, locked: 0, expired: 0, void: 0 };
  const key = coupon.normalize("NFKC").trim().toLowerCase();
  const term = user.normalize("NFKC").trim().replace(/-/g, "").toLowerCase();
  const filtered = visible.filter((row) => {
    if (couponId && row.couponId !== couponId) return false;
    const c = index.get(row.couponId);
    if (
      key &&
      ![c.name, c.code, c.id, row.id, row.order?.id || ""].some((v) =>
        v.normalize("NFKC").toLowerCase().includes(key),
      )
    )
      return false;
    if (
      term &&
      !row.userId.toLowerCase().includes(term) &&
      !customer(row.userId).phone.includes(term)
    )
      return false;
    if (source && row.source !== source) return false;
    if (
      (start && day(row.claimedAt) < start) ||
      (end && day(row.claimedAt) > end)
    )
      return false;
    const s = statusOf(row, today);
    counts[s]++;
    counts.all++;
    return !status || s === status;
  });
  if (req.query.export === "true")
    return success(
      res,
      filtered.map((r) => present(r, index, today)),
    );
  const page = Math.min(
    requested,
    Math.max(1, Math.ceil(filtered.length / pageSize)),
  );
  success(res, {
    counts,
    total: filtered.length,
    page,
    pageSize,
    list: filtered
      .slice((page - 1) * pageSize, page * pageSize)
      .map((r) => present(r, index, today)),
  });
});

function reasonOf(body) {
  if (
    typeof body?.reason !== "string" ||
    !body.reason.trim() ||
    body.reason.length > 100
  )
    throw new ApiError(400, "操作理由を100文字以内で入力してください。");
  return body.reason.trim();
}

// 客服发券独立于领券中心上架规则，仍然受模板状态、有效期及库存约束。
router.post("/", (req, res) => {
  const { index, rows } = res.locals.store;
  const user = customer(req.body?.userId);
  const c = available(
    res.locals.store,
    req.body?.couponId,
    user,
    "サポート発行",
  );
  const entry = log(
    "手動発行",
    res.locals.user.displayName,
    reasonOf(req.body),
  );
  const row = issue(c, user.id, "サポート発行", entry);
  req.app.locals.db.ledger.write([row, ...rows]);
  success(res, present(row, index, localDate()));
});

// 每次操作都重新校验状态。两名客服同时点作废时，后到的请求会收到 409。
router.post("/:id/:action", (req, res) => {
  const { rows, visible, index } = res.locals.store;
  const row = visible.find((r) => r.id === req.params.id);
  if (!row) throw new ApiError(404, "発行済みクーポンが見つかりません。");
  const state = statusOf(row, localDate());
  const action = req.params.action;
  const operator = res.locals.user.displayName;
  const reason = reasonOf(req.body);
  const entry = log("", operator, reason);
  let result = row;
  if (action === "void" && state === "unused") {
    row.voided = true;
    entry.action = "無効化";
  } else if (
    action === "reissue" &&
    ["expired", "void"].includes(state) &&
    !row.replacementId
  ) {
    // 过期模板可能已无法领取，因此允许选另一张有效券。原记录保留补发关联。
    const c = available(
      res.locals.store,
      req.body.couponId,
      customer(row.userId),
      "サポート発行",
    );
    entry.action = "再発行";
    result = issue(c, row.userId, "サポート再発行", {
      ...entry,
      reason: "元のクーポン " + row.id + " · " + reason,
    });
    row.replacementId = result.id;
    rows.unshift(result);
  } else if (action === "lock" && state === "unused") {
    entry.action = "注文をシミュレート";
    row.order = order(index.get(row.couponId), Date.now(), entry.at);
  } else if (action === "cancel" && state === "locked") {
    entry.action = "注文をキャンセル " + row.order.id;
    delete row.order;
  } else if (action === "pay" && state === "locked") {
    entry.action = "決済・利用確定";
    row.usedAt = entry.at;
  } else
    throw new ApiError(
      409,
      "現在のステータスでは操作できません。再読み込みしてください。",
    );
  row.logs ??= [];
  row.logs.unshift(entry);
  req.app.locals.db.ledger.write(rows);
  success(res, present(result, index, localDate()));
});
module.exports = router;

const express = require("express");
const { randomUUID } = require("node:crypto");
const { success, ApiError } = require("../utils/response");
const {
  withStatus,
  filterCoupons,
  statistics,
  validateCoupon,
} = require("../utils/coupon");
const { snapshot, log } = require("../utils/ledger");
const router = express.Router();

// 此路由挂载在 /api/coupons 下。每个请求重新读文件，多个浏览器共享同一份数据。
router.use((req, res, next) => {
  const store = snapshot(req.app.locals.db);
  res.locals.rows = store.coupons;
  res.locals.byCampaign = store.byCampaign;
  next();
});

// URL 参数通常是字符串。拒绝零、负数、小数和过大的数字，防止分页出现负下标。
function positiveInteger(value, fallback) {
  if (value === undefined) return fallback;
  if (
    typeof value !== "string" ||
    !/^[1-9]\d*$/.test(value) ||
    !Number.isSafeInteger(Number(value))
  ) {
    throw new ApiError(
      400,
      "ページ番号と表示件数には正の整数を指定してください。",
    );
  }
  return Number(value);
}

router.get("/", (req, res) => {
  const filtered = filterCoupons(res.locals.rows, req.query);
  const total = filtered.length;
  const pageSize = positiveInteger(req.query.pageSize, 6);
  const requested = positiveInteger(req.query.page, 1);
  // 从第 1 页开始。删除末页的最后一条记录后，返回新的最后一页和实际页码。
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requested, lastPage);
  const start = (page - 1) * pageSize;
  const list = filtered.slice(start, start + pageSize);
  success(res, { list, total, page, pageSize });
});

// 固定路径要写在 /:id 前面，否则 Express 会把 statistics 和 export 当作优惠券 ID。
router.get("/statistics", (req, res) => {
  success(res, statistics(res.locals.rows));
});

router.get("/export", (req, res) => {
  // 不分页，交给前端沿用原有的中文 CSV 格式和转义规则。
  success(res, filterCoupons(res.locals.rows, req.query));
});

function findCoupon(rows, id) {
  const coupon = rows.find((row) => row.id === id);
  if (!coupon)
    throw new ApiError(
      404,
      "クーポンが見つかりません。一覧を更新してください。",
    );
  return coupon;
}

router.get("/:id", (req, res) => {
  success(res, withStatus(findCoupon(res.locals.rows, req.params.id)));
});

router.post("/", (req, res) => {
  const rows = res.locals.rows;
  const fields = validateCoupon(req.body, rows, res.locals.byCampaign);
  const coupon = {
    ...fields,
    id: "CP" + randomUUID(),
    claimed: 0,
    used: 0,
    createdAt: new Date().toISOString(),
    creator: res.locals.user.displayName,
    history: [log("クーポンを作成", res.locals.user.displayName)],
  };
  rows.unshift(coupon);
  // 写入成功才返回成功，磁盘异常交给错误中间件处理。
  req.app.locals.db.coupons.write(rows);
  success(res, withStatus(coupon));
});

// PUT 提交整张表单，PATCH 只改变一个属性。二者都以 URL 中的 id 为准。
router.put("/:id", (req, res) => {
  const rows = res.locals.rows;
  const coupon = findCoupon(rows, req.params.id);
  const fields = validateCoupon(req.body, rows, res.locals.byCampaign, coupon);
  const changes = Object.keys(fields).filter(
    (key) => fields[key] !== coupon[key],
  );
  const labels = {
    name: "名称",
    code: "クーポンコード",
    type: "種類",
    minimum: "最低購入金額",
    total: "発行上限",
    value: "割引内容",
    startDate: "開始日",
    endDate: "終了日",
    description: "利用条件",
    enabled: "有効・無効",
    campaignId: "キャンペーン",
  };
  coupon.history ??= [];
  coupon.history.unshift(
    log(
      "クーポンを編集",
      res.locals.user.displayName,
      changes.map((k) => labels[k]).join("、"),
    ),
  );
  Object.assign(coupon, fields);
  req.app.locals.db.coupons.write(rows);
  success(res, withStatus(coupon));
});

router.patch("/:id/status", (req, res) => {
  const rows = res.locals.rows;
  const coupon = findCoupon(rows, req.params.id);
  if (typeof req.body?.enabled !== "boolean") {
    throw new ApiError(400, "enabled には真偽値を指定してください。");
  }
  coupon.enabled = req.body.enabled;
  coupon.history ??= [];
  coupon.history.unshift(
    log(
      coupon.enabled ? "有効にする" : "停止する",
      res.locals.user.displayName,
    ),
  );
  req.app.locals.db.coupons.write(rows);
  success(res, withStatus(coupon));
});

function removeCoupons(req, res, ids) {
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.some((id) => typeof id !== "string" || !id)
  ) {
    throw new ApiError(400, "削除するクーポンIDを配列で指定してください。");
  }
  // 批量操作先对所有 ID 做检查，再一次写入。若有一项已被其他用户删除，整批不写入。
  const selected = new Set(ids);
  const rows = res.locals.rows;
  const remaining = rows.filter((row) => !selected.has(row.id));
  if (rows.length - remaining.length !== selected.size) {
    throw new ApiError(
      404,
      "一部のクーポンが見つかりません。一覧を更新してください。",
    );
  }
  req.app.locals.db.coupons.write(remaining);
  success(res);
}

router.delete("/:id", (req, res) => removeCoupons(req, res, [req.params.id]));
router.post("/batch-delete", (req, res) =>
  removeCoupons(req, res, req.body?.ids),
);

module.exports = router;

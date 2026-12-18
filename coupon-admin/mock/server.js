// 运营后台统一以日本时间判断日期。开发机在其他时区时，领券、过期与报表仍在日本零点切换。
process.env.TZ = "Asia/Tokyo";

const express = require("express");
const path = require("node:path");
const { createDatabase } = require("./utils/database");
const { ApiError } = require("./utils/response");
const { delay } = require("./middleware/delay");
const { requireAuth } = require("./middleware/auth");
const authRoutes = require("./routes/auth");
const couponRoutes = require("./routes/coupon");

/**
 * Angular CLI 把浏览器发往 4200 的 /api 请求原样转到此处的 3000 端口。
 * Express 会按注册顺序执行中间件。观察一次 GET /api/coupons 的顺序：
 * 记录请求 → 模拟延迟 → 校验 Token → 调用路由 → 读取 JSON → 返回分页结果。
 * 把创建应用与监听端口分开，自动化测试就能用临时目录和随机端口。
 */
function createApp({
  // 日元和百分比折扣使用独立的演示数据，避免把旧版人民币与“几折”的数值误读成新单位。
  dataDir = path.join(__dirname, "data", "ja-JP"),
  simulateDelay = true,
} = {}) {
  const app = express();
  app.locals.db = createDatabase(dataDir);
  app.disable("x-powered-by");
  app.disable("etag");

  app.use((req, res, next) => {
    // 开发时可以同时对照浏览器的 Network 和终端日志。日志不记录密码、Token 或请求体。
    res.set("Cache-Control", "no-store");
    res.on("finish", () =>
      console.log(req.method, req.originalUrl.split("?")[0], res.statusCode),
    );
    next();
  });
  // 解析 Content-Type 为 application/json 的请求体，处理函数通过 req.body 读取表单。
  // 领券中心支持本地上传不超过 512 KB 的图片，转为 Base64 后留出约三分之一的空间。
  app.use("/api/coupon-center", express.json({ limit: "900kb" }));
  app.use(express.json({ limit: "100kb" }));
  if (simulateDelay) {
    app.use("/api/auth/login", delay(650));
    app.use("/api/coupons", delay(350));
  }

  // 登录接口对外开放。优惠券路由组统一挂载认证中间件，避免遗漏某个读写接口。
  app.use("/api/auth", authRoutes);
  app.use("/api/coupons", requireAuth, couponRoutes);
  app.use("/api", requireAuth, require("./routes/reports"));

  app.use((req, res) => {
    throw new ApiError(404, "指定されたAPIが見つかりません。");
  });

  // Express 通过四个参数识别错误中间件。校验、解析、文件读写错误统一返回 JSON，
  // 前端的 HTTP 拦截器因此可以从 error.error.message 读取日文提示。
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    let code = 500;
    let message =
      "データを読み書きできません。ログとデータファイルを確認してください。";
    if (error instanceof ApiError) {
      code = error.status;
      message = error.message;
    } else if (error.type === "entity.parse.failed") {
      code = 400;
      message = "リクエストのJSON形式が正しくありません。";
    } else if (error.type === "entity.too.large") {
      code = 413;
      message = "データのサイズを小さくしてから再度お試しください。";
    } else {
      console.error(error.message);
    }
    res.status(code).json({ code, message, data: null });
  });

  return app;
}

// 只有直接执行 node mock/server.js 才监听开发端口，测试中 require 本文件不会占用 3000。
if (require.main === module) {
  createApp().listen(3000, "127.0.0.1", (error) => {
    if (error) throw error;
    console.log(
      "クーポンのモックサーバーを起動しました。 http://127.0.0.1:3000/api",
    );
  });
}

module.exports = { createApp };

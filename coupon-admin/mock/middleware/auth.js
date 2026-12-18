const { createHash, randomBytes } = require("node:crypto");
const users = require("../data/users.json");
const { ApiError } = require("../utils/response");

// Token 是一串随机值。服务端只保存它的摘要，每次收到请求时用同样的算法查找会话。
// users.json 中的账号密码是公开的练习数据，真实系统应由正式身份认证服务处理。
function digest(token) {
  return createHash("sha256").update(token).digest("hex");
}

function issueSession(sessions, userId, remember) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = Date.now() + (remember ? 7 : 1) * 24 * 60 * 60 * 1000;
  // 在发放新 Token 时顺便清理过期会话，保留其他浏览器中尚未过期的登录。
  const active = sessions.read().filter((item) => item.expiresAt > Date.now());
  sessions.write([...active, { userId, tokenHash: digest(token), expiresAt }]);
  return { token, expiresAt };
}

// 守卫负责前端页面跳转，这个中间件负责保护接口。直接访问接口也必须通过检查。
function requireAuth(req, res, next) {
  const header = req.get("Authorization") || "";
  const match = /^Bearer (\S+)$/i.exec(header);
  if (!match) throw new ApiError(401, "ログインしてください。");

  const hash = digest(match[1]);
  const session = req.app.locals.db.sessions
    .read()
    .find((item) => item.tokenHash === hash && item.expiresAt > Date.now());
  const user = session && users.find((entry) => entry.id === session.userId);
  if (!user)
    throw new ApiError(
      401,
      "セッションの有効期限が切れました。再度ログインしてください。",
    );

  // res.locals 只在这一次请求中共享。profile 和 logout 可以直接使用验证后的结果。
  res.locals.user = user;
  res.locals.tokenHash = hash;
  next();
}

module.exports = { issueSession, requireAuth };

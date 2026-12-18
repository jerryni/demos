const express = require("express");
const users = require("../data/users.json");
const { issueSession, requireAuth } = require("../middleware/auth");
const { success, ApiError } = require("../utils/response");

const router = express.Router();

// server.js 已经挂载了 /api/auth 前缀，因此这里的 /login 对应 POST /api/auth/login。
// 登录是公开接口。前端提交表单，服务器检查账号密码，再签发有有效期的登录凭证。
router.post("/login", (req, res) => {
  const { username, password, remember } = req.body || {};
  const user = users.find(
    (entry) =>
      typeof username === "string" &&
      entry.username === username.trim() &&
      entry.password === password,
  );
  if (!user)
    throw new ApiError(401, "ログインIDまたはパスワードが正しくありません。");
  success(
    res,
    issueSession(req.app.locals.db.sessions, user.id, remember === true),
  );
});

// 只有 requireAuth 调用了 next() 才会运行后面的处理函数。
// 返回公开的个人资料，不能把包含 password 的整条用户记录发给浏览器。
router.get("/profile", requireAuth, (req, res) => {
  const { id, username, displayName, role } = res.locals.user;
  success(res, { id, username, displayName, role });
});

// 退出时撤销本次登录的 Token，其他浏览器的独立会话继续有效。
router.post("/logout", requireAuth, (req, res) => {
  const sessions = req.app.locals.db.sessions;
  sessions.write(
    sessions.read().filter((item) => item.tokenHash !== res.locals.tokenHash),
  );
  success(res);
});

module.exports = router;

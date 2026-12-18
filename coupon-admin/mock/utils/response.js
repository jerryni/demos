// HTTP 状态码决定 Angular 进入 next 还是 error，响应体则提供页面要展示的信息。
// 本项目约定成功时 code 为 200，data 可以是对象、数组，也可以是 null。
function success(res, data = null) {
  return res.json({ code: 200, message: "操作が完了しました。", data });
}

// 业务校验失败时抛出带状态码的异常，统一交给 server.js 末尾的错误中间件。
// 一般的文件读写异常不带这些标记，避免把本地文件路径等内部细节发给浏览器。
class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

module.exports = { success, ApiError };

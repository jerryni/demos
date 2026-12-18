// 返回一个 Express 中间件。next() 表示让 Express 继续匹配后续的中间件和路由。
// 将延迟放在这里，浏览器 Network 面板就能观察到请求耗时，前端不再需要 timer()。
function delay(milliseconds) {
  return (req, res, next) => {
    setTimeout(next, milliseconds);
  };
}

module.exports = { delay };

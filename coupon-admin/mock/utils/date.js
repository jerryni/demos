// 有效期按本地日历日计算。直接用 toISOString() 会先转成 UTC，凌晨可能少一天。
function localDate(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return [date.getFullYear(), month, day].join("-");
}

// 既要检查格式，也要排除 2 月 30 日这种会被 JavaScript 自动推到下月的日期。
function isDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const date = new Date(value + "T00:00:00Z");
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

module.exports = { localDate, isDate };

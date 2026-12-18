const { withStatus } = require("./coupon");
// 以现有模板初始化一版投放。即使先访问详情页，也能查询到与领券中心一致的已发布规则。
function seedCenter(coupons) {
  const categories = ["おすすめ", "新規限定", "会員"];
  const items = coupons
    .filter((c) => withStatus(c).status === "active")
    .slice(0, 5)
    .map((c, i) => ({
      couponId: c.id,
      category: categories[i === 1 ? 1 : i === 4 ? 2 : 0],
      online: true,
      scope: i === 1 ? "new" : i === 4 ? "member" : "all",
      limit: 1,
      daily: 1,
      start: c.startDate,
      end: c.endDate,
    }));
  const initial = {
    title: "コアラのクーポンセンター",
    subtitle: "今だけ使える冬のクーポン",
    banner: "",
    categories,
    items,
  };
  const config = {
    draft: initial,
    published: initial,
    version: 1,
    publishedAt: new Date().toISOString(),
  };

  return [config];
}
module.exports = { seedCenter };

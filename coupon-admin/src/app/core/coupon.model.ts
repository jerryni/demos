export type CouponType = "cash" | "discount" | "shipping";
export type CouponStatus = "active" | "scheduled" | "expired" | "paused";
export interface Coupon {
  // 当前投放活动，历史领取记录保留发放时的活动 ID。
  campaignId: string;
  creator?: string;
  id: string;
  name: string;
  code: string;
  type: CouponType;
  value: number;
  minimum: number;
  total: number;
  claimed: number;
  used: number;
  startDate: string;
  endDate: string;
  enabled: boolean;
  // Express 根据开关和有效期计算，列表标签、统计和 CSV 导出使用同一个状态。
  status: CouponStatus;
  description: string;
  createdAt: string;
}

// Omit 从 Coupon 中去掉服务端负责生成或维护的字段，留下新建和编辑共用的表单字段。
export type CouponInput = Omit<
  Coupon,
  "id" | "creator" | "createdAt" | "claimed" | "used" | "status"
>;

export interface CouponFilter {
  keyword: string;
  type: CouponType | "all";
  status: CouponStatus | "all";
}

// list 只有一页数据，total 是筛选后所有页的记录总数。
export interface CouponPage {
  list: Coupon[];
  total: number;
  page: number;
  pageSize: number;
}

// Record 表示按类型或状态名索引的对象，例如 byStatus.active 是进行中的券数。
export interface CouponStatistics {
  total: number;
  claimed: number;
  used: number;
  byType: Record<CouponType, number>;
  byStatus: Record<CouponStatus, number>;
}
export const TYPE_LABELS: Record<CouponType, string> = {
  cash: "定額割引",
  discount: "定率割引",
  shipping: "送料無料",
};
export const STATUS_LABELS: Record<CouponStatus, string> = {
  active: "実施中",
  scheduled: "開始前",
  expired: "期限切れ",
  paused: "停止中",
};
// 日本不实行夏令时。先平移到 UTC+9 再取年月日，避免凌晨时取到 UTC 的前一天。
// API 和日期输入框使用 YYYY-MM-DD，页面展示和 CSV 则使用日本常用的斜线格式。
export function dateString(date: Date): string {
  return new Date(date.getTime() + 9 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}
export function relativeDate(days: number): string {
  return dateString(new Date(Date.now() + days * 86400000));
}
export function couponValue(coupon: Coupon): string {
  return coupon.type === "shipping"
    ? "送料無料"
    : coupon.type === "discount"
      ? `${coupon.value}% OFF`
      : `${coupon.value.toLocaleString("ja-JP")}円引き`;
}

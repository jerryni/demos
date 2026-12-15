export type CouponType = "cash" | "discount" | "shipping";
export type CouponStatus = "active" | "scheduled" | "expired" | "paused";
export interface Coupon {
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
  description: string;
  createdAt: string;
}
export const TYPE_LABELS: Record<CouponType, string> = {
  cash: "满减券",
  discount: "折扣券",
  shipping: "包邮券",
};
export const STATUS_LABELS: Record<CouponStatus, string> = {
  active: "进行中",
  scheduled: "未开始",
  expired: "已过期",
  paused: "已停用",
};
export function dateString(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function relativeDate(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return dateString(date);
}
export function couponStatus(coupon: Coupon): CouponStatus {
  const today = dateString(new Date());
  if (!coupon.enabled) return "paused";
  if (coupon.endDate < today) return "expired";
  if (coupon.startDate > today) return "scheduled";
  return "active";
}
export function couponValue(coupon: Coupon): string {
  return coupon.type === "shipping"
    ? "免运费"
    : coupon.type === "discount"
      ? `${coupon.value} 折`
      : `¥ ${coupon.value}`;
}

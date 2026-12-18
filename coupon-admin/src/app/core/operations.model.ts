import { Coupon } from "./coupon.model";
export type UserStatus = "unused" | "locked" | "used" | "expired" | "void";
export const STATES: Record<UserStatus, string> = {
  unused: "未使用",
  locked: "注文中",
  used: "使用済み",
  expired: "期限切れ",
  void: "無効",
};
export interface Entry {
  action: string;
  at: string;
  operator: string;
  reason: string;
}
// state 保存管理员的选择，status 由服务端结合日期计算。两者不同，例如已上线的活动可能还没开始。
export type CampaignStatus =
  | "draft"
  | "scheduled"
  | "active"
  | "offline"
  | "ended";
export const CAMPAIGN_STATES: Record<CampaignStatus, string> = {
  draft: "下書き",
  scheduled: "開始前",
  active: "実施中",
  offline: "停止中",
  ended: "終了",
};
export const AUDIENCES = {
  all: "全ユーザー",
  new: "新規ユーザー",
  member: "会員",
  regular: "一般ユーザー",
};
export interface CampaignInput {
  name: string;
  description: string;
  startDate: string;
  endDate: string;
  budget: number;
  scope: keyof typeof AUDIENCES;
  channels: string[];
  couponIds: string[];
  state: "draft" | "online" | "offline";
}
export interface Campaign extends CampaignInput {
  id: string;
  version: number;
  status: CampaignStatus;
  firstClaimDate?: string;
  claimed: number;
  used: number;
  spent: number;
  gmv: number;
  creator: string;
  editor?: string;
  updatedAt: string;
}
export interface CampaignDetail extends Campaign {
  coupons: Coupon[];
}
export function allowsIssue(
  c: Campaign | undefined,
  channel: string,
  group?: string,
) {
  return (
    !!c &&
    c.status === "active" &&
    c.spent < c.budget &&
    c.channels.includes(channel) &&
    (!group || c.scope === "all" || c.scope === group)
  );
}
// 模板和用户持有的券使用不同 ID。一条记录最多关联一个订单，待支付也有订单号。
export interface UserCoupon {
  id: string;
  couponId: string;
  name: string;
  userId: string;
  phone: string;
  status: UserStatus;
  campaignId: string;
  source: string;
  claimedAt: string;
  expires: string;
  usedAt?: string;
  logs?: Entry[];
  replacementId?: string;
  order?: {
    id: string;
    gross: number;
    saving: number;
    paid: number;
    createdAt: string;
  };
}
export type Query = Record<string, string | number>;
export interface Records {
  list: UserCoupon[];
  page: number;
  pageSize: number;
  total: number;
  counts: Record<string, number>;
}
export interface Day {
  date: string;
  claimed: number;
  used: number;
}
export interface Metrics {
  claimed: number;
  used: number;
  saving: number;
  gmv: number;
  rate: number;
}
export interface Report {
  coupon: Coupon;
  summary: Metrics;
  days: Day[];
  logs: Entry[];
  placement?: Placement;
}
export interface Performance {
  summary: Metrics & { people: number };
  days: Day[];
  channels: { name: string; value: number }[];
  funnel: number[];
  items: (Metrics & { id: string; name: string; deleted?: boolean })[];
}
export interface Placement {
  couponId: string;
  category: string;
  online: boolean;
  scope: string;
  start: string;
  end: string;
  limit: number;
  daily: number;
}
export interface CenterConfig {
  title: string;
  subtitle: string;
  banner: string;
  categories: string[];
  items: Placement[];
}
export interface Versions {
  counts: Record<string, { total: number; daily: number }>;
  draft: CenterConfig;
  published: CenterConfig;
  version: number;
  publishedAt: string;
}

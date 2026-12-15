import { Injectable } from "@angular/core";
import { map, Observable, timer } from "rxjs";
import { Coupon } from "./coupon.model";
import { seedCoupons } from "./seed";
@Injectable({ providedIn: "root" })
export class CouponService {
  private readonly key = "coupon-admin.coupons.v1";
  private request<T>(operation: () => T): Observable<T> {
    return timer(350).pipe(map(operation));
  }
  private read(): Coupon[] {
    const raw = localStorage.getItem(this.key);
    if (!raw) {
      const initial = seedCoupons();
      this.write(initial);
      return initial;
    }
    try {
      const result: unknown = JSON.parse(raw);
      if (
        !Array.isArray(result) ||
        !result.every(
          (row) =>
            row &&
            typeof row.id === "string" &&
            typeof row.name === "string" &&
            typeof row.code === "string" &&
            ["cash", "discount", "shipping"].includes(row.type) &&
            typeof row.total === "number" &&
            typeof row.claimed === "number" &&
            typeof row.used === "number" &&
            typeof row.value === "number" &&
            typeof row.minimum === "number" &&
            typeof row.startDate === "string" &&
            typeof row.endDate === "string" &&
            typeof row.enabled === "boolean",
        )
      )
        throw new Error("invalid data");
      return result as Coupon[];
    } catch {
      throw new Error(
        "本地优惠券数据无法读取。请备份后清除 coupon-admin.coupons.v1 存储，再刷新页面。",
      );
    }
  }
  private write(coupons: Coupon[]): void {
    try {
      localStorage.setItem(this.key, JSON.stringify(coupons));
    } catch {
      throw new Error("保存失败，请检查浏览器的本地存储权限或可用空间。");
    }
  }
  list(): Observable<Coupon[]> {
    return this.request(() => this.read());
  }
  save(input: Coupon): Observable<Coupon> {
    return this.request(() => {
      const coupons = this.read();
      const coupon = {
        ...input,
        code: input.code.trim().toUpperCase(),
        name: input.name.trim(),
      };
      if (
        coupons.some(
          (item) =>
            item.id !== coupon.id &&
            item.code.toLowerCase() === coupon.code.toLowerCase(),
        )
      )
        throw new Error("这个优惠码已存在，请换一个试试。");
      if (!coupon.name || !/^[A-Z0-9_-]{3,24}$/.test(coupon.code))
        throw new Error("请填写有效的名称和优惠码。");
      if (coupon.startDate > coupon.endDate)
        throw new Error("结束日期不能早于开始日期。");
      if (
        !Number.isInteger(coupon.total) ||
        coupon.total < Math.max(1, coupon.claimed)
      )
        throw new Error("发行量必须是正整数，且不能小于已领取数量。");
      if (
        coupon.type === "cash" &&
        (coupon.value <= 0 ||
          (coupon.minimum > 0 && coupon.minimum < coupon.value))
      )
        throw new Error("满减门槛不能小于优惠金额（无门槛时可填 0）。");
      if (
        coupon.type === "discount" &&
        (coupon.value < 0.1 || coupon.value > 9.9)
      )
        throw new Error("折扣必须在 0.1 到 9.9 折之间。");
      const index = coupons.findIndex((item) => item.id === coupon.id);
      if (coupon.id && index === -1)
        throw new Error("这张优惠券已被删除，请刷新列表。");
      if (index >= 0) coupons[index] = coupon;
      else {
        coupon.id = `CP${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6)}`;
        coupon.createdAt = new Date().toISOString();
        coupons.unshift(coupon);
      }
      this.write(coupons);
      return coupon;
    });
  }
  remove(ids: string[]): Observable<void> {
    return this.request(() =>
      this.write(this.read().filter((item) => !ids.includes(item.id))),
    );
  }
  setEnabled(id: string, enabled: boolean): Observable<void> {
    return this.request(() => {
      const coupons = this.read();
      const item = coupons.find((coupon) => coupon.id === id);
      if (!item) throw new Error("优惠券不存在，请刷新列表。");
      item.enabled = enabled;
      this.write(coupons);
    });
  }
}

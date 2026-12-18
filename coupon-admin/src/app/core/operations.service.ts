import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { map } from "rxjs";
import { ApiResponse } from "./api.model";
import {
  Campaign,
  CampaignDetail,
  CampaignInput,
  CenterConfig,
  Performance,
  Query,
  Records,
  Report,
  UserCoupon,
  Versions,
} from "./operations.model";

@Injectable({ providedIn: "root" })
export class OperationsService {
  constructor(private http: HttpClient) {}
  // T 由调用处传入，例如 get<Records> 会让 TypeScript 知道 data 包含 list 和 total。
  private get<T>(path: string, params: Query = {}) {
    return this.http
      .get<ApiResponse<T>>("/api/" + path, { params })
      .pipe(map((r) => r.data));
  }
  campaigns() {
    return this.get<Campaign[]>("campaigns");
  }
  campaign(id: string) {
    return this.get<CampaignDetail>("campaigns/" + encodeURIComponent(id));
  }
  // 复制与新建都走 POST，复制时不携带原活动的 ID、已用预算或统计数据。
  saveCampaign(
    input: CampaignInput,
    owners: Record<string, string>,
    current?: Campaign,
  ) {
    const body = { ...input, owners, version: current?.version };
    return (
      current
        ? this.http.put<ApiResponse<Campaign>>(
            "/api/campaigns/" + encodeURIComponent(current.id),
            body,
          )
        : this.http.post<ApiResponse<Campaign>>("/api/campaigns", body)
    ).pipe(map((r) => r.data));
  }
  toggleCampaign(c: Campaign) {
    // 上下线只改状态。version 帮服务端检查当前页面拿到的是否仍是最新版。
    const url = "/api/campaigns/" + encodeURIComponent(c.id) + "/status";
    const state = c.state === "online" ? "offline" : "online";
    return this.http
      .patch<ApiResponse<Campaign>>(url, { state, version: c.version })
      .pipe(map((r) => r.data));
  }
  deleteCampaign(c: Campaign) {
    return this.http.delete<ApiResponse<null>>(
      "/api/campaigns/" + encodeURIComponent(c.id),
      { params: { version: c.version } },
    );
  }
  report(id: string, days: number) {
    return this.get<Report>("reports/coupons/" + encodeURIComponent(id), {
      days,
    });
  }
  analytics(query: Query) {
    return this.get<Performance>("analytics", query);
  }
  records(filter: Query) {
    return this.get<Records>("user-coupons", filter);
  }
  exportRecords(filter: Query) {
    return this.get<UserCoupon[]>("user-coupons", {
      ...filter,
      export: "true",
    });
  }
  // 客服手动发券使用集合路径。作废、支付、补发等以用户券 ID 为准，不能传模板 ID。
  action(
    action: string,
    id: string,
    body: { userId: string; couponId: string; reason: string },
  ) {
    const url =
      "/api/user-coupons" +
      (id ? "/" + encodeURIComponent(id) + "/" + action : "");
    return this.http
      .post<ApiResponse<UserCoupon>>(url, body)
      .pipe(map((r) => r.data));
  }
  center() {
    return this.get<Versions>("coupon-center");
  }
  saveCenter(config: CenterConfig, version: number, publish: boolean) {
    return this.http
      .put<
        ApiResponse<Versions>
      >("/api/coupon-center/" + (publish ? "publish" : "draft"), { config, version })
      .pipe(map((r) => r.data));
  }
  claim(userId: string, couponId: string) {
    return this.http
      .post<
        ApiResponse<{
          id: string;
          claimed: number;
          counts: { total: number; daily: number };
        }>
      >("/api/coupon-center/claim", { userId, couponId })
      .pipe(map((r) => r.data));
  }
}

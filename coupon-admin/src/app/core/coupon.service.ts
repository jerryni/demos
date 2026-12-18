import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { BehaviorSubject, tap, map, Observable } from "rxjs";
import { ApiResponse } from "./api.model";
import {
  Coupon,
  CouponFilter,
  CouponInput,
  CouponPage,
  CouponStatistics,
} from "./coupon.model";

/**
 * 组件关心何时加载以及如何显示。这个服务负责决定 URL、HTTP 方法和请求参数。
 * 模拟延迟、业务校验和 JSON 读写已移至 Express。以后接入同样格式的真实接口时，
 * 可以沿用这里的调用方式。所有请求都由 ApiInterceptor 统一处理 Token 和错误。
 */
@Injectable({ providedIn: "root" })
export class CouponService {
  // 相对路径会发到当前站点。开发阶段由 Angular CLI 按 proxy.conf.json 转发给 3000。
  private readonly baseUrl = "/api/coupons";

  // 统计请求成功后通知公共侧栏。BehaviorSubject 会把最近一次结果交给新订阅者。
  private total = new BehaviorSubject<number | null>(null);
  readonly total$ = this.total.asObservable();
  constructor(private http: HttpClient) {}

  list(
    filter: CouponFilter,
    page: number,
    pageSize: number,
  ): Observable<CouponPage> {
    // HttpClient 自动把 params 编码成查询字符串，中文、空格等无需自己拼接和转义。
    // map 取出响应中的 data，使组件收到 { list, total, page, pageSize }。
    return this.http
      .get<ApiResponse<CouponPage>>(this.baseUrl, {
        params: { ...filter, page, pageSize },
      })
      .pipe(map((response) => response.data));
  }

  statistics(): Observable<CouponStatistics> {
    // 概览、状态标签与顶部数字都统计全库，不能用当前页的 6 条记录计算。
    return this.http
      .get<ApiResponse<CouponStatistics>>(this.baseUrl + "/statistics")
      .pipe(
        map((response) => response.data),
        tap((stats) => this.total.next(stats.total)),
      );
  }

  detail(id: string): Observable<Coupon> {
    return this.http
      .get<ApiResponse<Coupon>>(this.baseUrl + "/" + encodeURIComponent(id))
      .pipe(map((response) => response.data));
  }

  save(input: CouponInput, id?: string): Observable<Coupon> {
    // 创建用 POST，编辑用 PUT。两者都返回服务端最终保存的优惠券。
    const request = id
      ? this.http.put<ApiResponse<Coupon>>(
          this.baseUrl + "/" + encodeURIComponent(id),
          input,
        )
      : this.http.post<ApiResponse<Coupon>>(this.baseUrl, input);
    return request.pipe(map((response) => response.data));
  }

  remove(ids: string[]): Observable<void> {
    // 单条删除直接把 ID 放在路径上。批量删除一次提交数组，避免循环发送多条请求。
    const request =
      ids.length === 1
        ? this.http.delete<ApiResponse<null>>(
            this.baseUrl + "/" + encodeURIComponent(ids[0]),
          )
        : this.http.post<ApiResponse<null>>(this.baseUrl + "/batch-delete", {
            ids,
          });
    return request.pipe(map(() => undefined));
  }

  setEnabled(id: string, enabled: boolean): Observable<Coupon> {
    // 只修改开关，用 PATCH 避免覆盖其他字段。
    return this.http
      .patch<
        ApiResponse<Coupon>
      >(this.baseUrl + "/" + encodeURIComponent(id) + "/status", { enabled })
      .pipe(map((response) => response.data));
  }

  exportRows(filter: CouponFilter): Observable<Coupon[]> {
    // 导出的是全部筛选结果，所以这里只传条件，不传 page 和 pageSize。
    return this.http
      .get<ApiResponse<Coupon[]>>(this.baseUrl + "/export", {
        params: { ...filter },
      })
      .pipe(map((response) => response.data));
  }
}

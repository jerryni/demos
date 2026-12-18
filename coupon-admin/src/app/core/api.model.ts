/**
 * Express 的成功响应都有同一层外壳。T 表示 data 里真正的数据类型。
 * 例如 ApiResponse<Coupon> 包含一张券，ApiResponse<CouponPage> 包含一整页。
 * TypeScript 只在编译时检查这个接口，网络上的 JSON 仍由服务器实际生成。
 */
export interface ApiResponse<T> {
  code: number;
  message: string;
  data: T;
}

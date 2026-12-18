import { NgModule } from "@angular/core";
import { RouterModule, Routes } from "@angular/router";
import { AuthGuard } from "./core/auth.service";
import { LayoutComponent } from "./layout/layout.component";
import { LoginComponent } from "./pages/login/login.component";

// forRoot 只在根模块配置一次。匹配 /coupons/CP1001 时先创建 LayoutComponent，
// 再将详情组件放到布局自己的 router-outlet，登录页则直接占据最外层 outlet。
const routes: Routes = [
  { path: "login", component: LoginComponent },
  {
    path: "",
    component: LayoutComponent,
    canActivate: [AuthGuard],
    canActivateChild: [AuthGuard],
    children: [
      { path: "", pathMatch: "full", redirectTo: "coupons" },
      // loadChildren 只有访问相应页面才下载代码。动态 import 返回模块，不能再在 AppModule 手动导入它。
      {
        path: "campaigns",
        loadChildren: () =>
          import("./pages/campaigns/campaigns.module").then(
            (m) => m.CampaignsModule,
          ),
      },
      {
        path: "user-coupons",
        loadChildren: () =>
          import("./pages/user-coupons/user-coupons.module").then(
            (m) => m.UserCouponsModule,
          ),
      },
      {
        path: "coupon-center",
        loadChildren: () =>
          import("./pages/center/center.module").then((m) => m.CenterModule),
      },
      {
        path: "analytics",
        loadChildren: () =>
          import("./pages/analytics/analytics.module").then(
            (m) => m.AnalyticsModule,
          ),
      },
      {
        path: "",
        loadChildren: () =>
          import("./pages/coupons/coupons.module").then((m) => m.CouponsModule),
      },
    ],
  },
  { path: "**", redirectTo: "coupons" },
];
@NgModule({
  imports: [RouterModule.forRoot(routes, { scrollPositionRestoration: "top" })],
  exports: [RouterModule],
})
export class AppRoutingModule {}

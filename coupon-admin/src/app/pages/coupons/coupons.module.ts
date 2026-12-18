import { NgModule } from "@angular/core";
import { RouterModule } from "@angular/router";
import { MatTabsModule } from "@angular/material/tabs";
import { SharedModule } from "../../shared/shared.module";
import { CouponsComponent } from "./coupons.component";
import { CouponEditorModule } from "./coupon-editor.module";
import { CouponDetailComponent } from "./coupon-detail.component";
import { LedgerModule } from "../../shared/ledger/ledger.module";

// forChild 在已存在的 Router 上注册子路由，:id 是参数。列表和概览共用统计卡片。
@NgModule({
  declarations: [CouponsComponent, CouponDetailComponent],
  imports: [
    SharedModule,
    MatTabsModule,
    CouponEditorModule,
    LedgerModule,
    RouterModule.forChild([
      {
        path: "overview",
        component: CouponsComponent,
        data: { overview: true },
      },
      { path: "coupons", component: CouponsComponent },
      { path: "coupons/:id", component: CouponDetailComponent },
    ]),
  ],
})
export class CouponsModule {}

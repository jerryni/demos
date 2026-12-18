import { NgModule, Component } from "@angular/core";
import { RouterModule } from "@angular/router";
import { LedgerModule } from "../../shared/ledger/ledger.module";

// 空 couponId 表示查询所有模板，在详情页则会明确传入一个模板 ID。
@Component({
  selector: "app-user-coupons",
  template: '<app-ledger couponId=""></app-ledger>',
})
export class UserCouponsComponent {}
@NgModule({
  imports: [
    LedgerModule,
    RouterModule.forChild([{ path: "", component: UserCouponsComponent }]),
  ],
  declarations: [UserCouponsComponent],
})
export class UserCouponsModule {}

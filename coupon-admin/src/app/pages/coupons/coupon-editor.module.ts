import { NgModule } from "@angular/core";
import { SharedModule } from "../../shared/shared.module";
import { CouponDialogComponent } from "./coupon-dialog.component";

// 活动和优惠券都是懒加载模块，表单只在此声明一次，两边通过 MatDialog 打开。
// 单独拆出弹窗可以避免在活动模块重复注册优惠券的子路由。
@NgModule({ imports: [SharedModule], declarations: [CouponDialogComponent] })
export class CouponEditorModule {}

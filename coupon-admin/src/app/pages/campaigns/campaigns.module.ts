import { CouponEditorModule } from "../coupons/coupon-editor.module";
import { NgModule } from "@angular/core";
import { RouterModule } from "@angular/router";
import { SharedModule } from "../../shared/shared.module";
import { CampaignListComponent } from "./campaign-list.component";
import { CampaignEditorComponent } from "./campaign-editor.component";
import { CampaignDetailComponent } from "./campaign-detail.component";
import { CampaignActionsComponent } from "./campaign-actions.component";

// 根路由已经匹配了 /campaigns，这里只写剩余路径。
// 固定的 new 排在 :id 前面，防止 Angular 把 new 当作一个活动编号。
@NgModule({
  declarations: [
    CampaignListComponent,
    CampaignEditorComponent,
    CampaignDetailComponent,
    CampaignActionsComponent,
  ],
  imports: [
    SharedModule,
    CouponEditorModule,
    RouterModule.forChild([
      { path: "", component: CampaignListComponent },
      { path: "new", component: CampaignEditorComponent },
      { path: ":id/edit", component: CampaignEditorComponent },
      { path: ":id", component: CampaignDetailComponent },
    ]),
  ],
})
export class CampaignsModule {}

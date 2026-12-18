import { MatDialog } from "@angular/material/dialog";
import { CouponDialogComponent } from "../coupons/coupon-dialog.component";
import { CouponService } from "../../core/coupon.service";
import { Component, OnDestroy, OnInit } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { finalize, Subscription } from "rxjs";
import { OperationsService } from "../../core/operations.service";
import {
  AUDIENCES,
  CAMPAIGN_STATES,
  CampaignDetail,
} from "../../core/operations.model";
import {
  couponValue,
  STATUS_LABELS,
  TYPE_LABELS,
} from "../../core/coupon.model";

@Component({
  selector: "app-campaign-detail",
  templateUrl: "./campaign-detail.component.html",
  styleUrls: ["./campaign-detail.component.scss"],
})
export class CampaignDetailComponent implements OnInit, OnDestroy {
  data?: CampaignDetail;
  labels = CAMPAIGN_STATES;
  scopes = AUDIENCES;
  types = TYPE_LABELS;
  statuses = STATUS_LABELS;
  discount = couponValue;
  loading = true;
  error = "";
  private request?: Subscription;
  constructor(
    private dialog: MatDialog,
    private coupons: CouponService,
    private api: OperationsService,
    private route: ActivatedRoute,
    public router: Router,
  ) {}
  createCoupon(campaignId: string) {
    this.dialog
      .open(CouponDialogComponent, {
        width: "640px",
        maxWidth: "94vw",
        data: { campaignId },
      })
      .afterClosed()
      .subscribe((saved) => {
        if (!saved) return;
        this.load();
        this.coupons
          .statistics()
          .subscribe({ error: (e: Error) => (this.error = e.message) });
      });
  }
  ngOnInit() {
    this.load();
  }
  ngOnDestroy() {
    this.request?.unsubscribe();
  }
  // 从地址读取活动 ID，刷新页面或直接打开书签时也能查到同一条记录。
  load() {
    this.request?.unsubscribe();
    this.loading = true;
    this.error = "";
    this.request = this.api
      .campaign(this.route.snapshot.paramMap.get("id")!)
      .pipe(finalize(() => (this.loading = false)))
      .subscribe({
        next: (data) => (this.data = data),
        error: (e: Error) => (this.error = e.message),
      });
  }
}

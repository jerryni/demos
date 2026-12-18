import { Component, OnInit, OnDestroy } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { MatDialog } from "@angular/material/dialog";
import { MatSnackBar } from "@angular/material/snack-bar";
import { Subscription, forkJoin, finalize } from "rxjs";
import {
  Coupon,
  STATUS_LABELS,
  TYPE_LABELS,
  couponValue,
} from "../../core/coupon.model";
import { CouponService } from "../../core/coupon.service";
import { Report } from "../../core/operations.model";
import { OperationsService } from "../../core/operations.service";
import { CouponDialogComponent } from "./coupon-dialog.component";
import { trend } from "../../shared/trend";
import { InfoDialogComponent } from "../../shared/info-dialog.component";

@Component({
  selector: "app-coupon-detail",
  templateUrl: "./coupon-detail.component.html",
  styleUrls: ["./coupon-detail.component.scss"],
})
export class CouponDetailComponent implements OnInit, OnDestroy {
  report?: Report;
  line = trend([]);
  campaign = "";
  id = "";
  days = 7;
  loading = false;
  busy = false;
  error = "";
  logPage = 0;
  status = STATUS_LABELS;
  types = TYPE_LABELS;
  value = couponValue;
  private params?: Subscription;
  private request?: Subscription;
  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private ops: OperationsService,
    private coupons: CouponService,
    private dialog: MatDialog,
    private snack: MatSnackBar,
  ) {}
  ngOnInit() {
    // 同一路由由 CP1001 切到 CP1002 时 Angular 会复用组件，订阅 paramMap 才能收到变化。
    this.params = this.route.paramMap.subscribe((params) => {
      this.id = params.get("id")!;
      this.report = undefined;
      this.load();
    });
  }
  ngOnDestroy() {
    this.params?.unsubscribe();
    this.request?.unsubscribe();
  }
  load(days = this.days) {
    this.request?.unsubscribe();
    this.loading = true;
    this.error = "";
    this.days = days;
    this.request = forkJoin({
      report: this.ops.report(this.id, days),
      campaigns: this.ops.campaigns(),
    })
      .pipe(finalize(() => (this.loading = false)))
      .subscribe({
        next: ({ report, campaigns }) => {
          this.report = report;
          this.line = trend(report.days);
          this.logPage = 0;
          this.campaign =
            campaigns.find((c) => c.id === report.coupon.campaignId)?.name ||
            "未設定";
        },
        error: (e: Error) => (this.error = e.message),
      });
  }
  edit(coupon: Coupon, copy = false) {
    this.dialog
      .open(CouponDialogComponent, {
        width: "640px",
        maxWidth: "94vw",
        data: { coupon, copy },
      })
      .afterClosed()
      .subscribe((saved?: Coupon) => {
        if (!saved) return;
        if (copy) {
          this.coupons.statistics().subscribe();
          void this.router.navigate(["/coupons", saved.id]);
        } else this.load();
      });
  }
  toggle(coupon: Coupon) {
    const action = coupon.enabled ? "停止する" : "有効にする";
    this.dialog
      .open(InfoDialogComponent, {
        width: "420px",
        data: {
          title: coupon.enabled
            ? "このクーポンを停止しますか？"
            : "このクーポンを有効にしますか？",
          message: coupon.enabled
            ? "新規取得を停止します。発行済みのクーポンは有効期限まで利用できます。"
            : "有効期間内であれば配布を再開します。",
          confirm: action,
        },
      })
      .afterClosed()
      .subscribe((ok) => {
        if (!ok) return;
        this.busy = true;
        this.coupons
          .setEnabled(coupon.id, !coupon.enabled)
          .pipe(finalize(() => (this.busy = false)))
          .subscribe({
            next: () => this.load(),
            error: (e: Error) => this.snack.open(e.message, "閉じる"),
          });
      });
  }
}

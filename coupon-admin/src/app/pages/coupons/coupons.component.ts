import { Component, OnDestroy, OnInit } from "@angular/core";
import { FormBuilder } from "@angular/forms";
import { ActivatedRoute } from "@angular/router";
import { MatDialog } from "@angular/material/dialog";
import { MatSnackBar } from "@angular/material/snack-bar";
import { PageEvent } from "@angular/material/paginator";
import { finalize, Subject, takeUntil } from "rxjs";
import { AuthService } from "../../core/auth.service";
import {
  Coupon,
  CouponStatus,
  CouponType,
  couponStatus,
  couponValue,
  TYPE_LABELS,
  STATUS_LABELS,
} from "../../core/coupon.model";
import { CouponService } from "../../core/coupon.service";
import { CouponDialogComponent } from "./coupon-dialog.component";
import { InfoDialogComponent } from "../../shared/info-dialog.component";
@Component({
  selector: "app-coupons",
  templateUrl: "./coupons.component.html",
  styleUrls: ["./coupons.component.scss"],
})
export class CouponsComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();
  coupons: Coupon[] = [];
  loading = true;
  busy = false;
  error = "";
  mobileMenu = false;
  overview = false;
  pageIndex = 0;
  pageSize = 6;
  selected = new Set<string>();
  status: "all" | CouponStatus = "all";
  applied = { query: "", type: "all" };
  filterForm = this.fb.nonNullable.group({ query: [""], type: ["all"] });
  readonly columns = [
    "select",
    "name",
    "value",
    "validity",
    "usage",
    "status",
    "actions",
  ];
  readonly types = TYPE_LABELS;
  readonly statuses = STATUS_LABELS;
  readonly statusTabs: { id: "all" | CouponStatus; label: string }[] = [
    { id: "all", label: "全部优惠券" },
    { id: "active", label: "进行中" },
    { id: "scheduled", label: "未开始" },
    { id: "expired", label: "已过期" },
    { id: "paused", label: "已停用" },
  ];
  readonly typeList: CouponType[] = ["cash", "discount", "shipping"];
  readonly today = new Date();
  getStatus = couponStatus;
  getValue = couponValue;
  constructor(
    private fb: FormBuilder,
    private api: CouponService,
    public auth: AuthService,
    private dialog: MatDialog,
    private snack: MatSnackBar,
    private route: ActivatedRoute,
  ) {}
  ngOnInit(): void {
    this.overview = this.route.snapshot.data["overview"] === true;
    this.load();
  }
  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
  load(): void {
    this.loading = true;
    this.error = "";
    this.api
      .list()
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => (this.loading = false)),
      )
      .subscribe({
        next: (coupons) => {
          this.coupons = coupons;
          this.selected.clear();
          this.pageIndex = Math.min(
            this.pageIndex,
            Math.max(0, Math.ceil(this.filtered.length / this.pageSize) - 1),
          );
        },
        error: (error: Error) => (this.error = error.message),
      });
  }
  get filtered(): Coupon[] {
    const query = this.applied.query.trim().toLowerCase();
    return this.coupons.filter(
      (coupon) =>
        (this.status === "all" || couponStatus(coupon) === this.status) &&
        (this.applied.type === "all" || coupon.type === this.applied.type) &&
        (!query ||
          coupon.name.toLowerCase().includes(query) ||
          coupon.code.toLowerCase().includes(query)),
    );
  }
  get visible(): Coupon[] {
    return this.filtered.slice(
      this.pageIndex * this.pageSize,
      (this.pageIndex + 1) * this.pageSize,
    );
  }
  get claimed(): number {
    return this.coupons.reduce((sum, coupon) => sum + coupon.claimed, 0);
  }
  get used(): number {
    return this.coupons.reduce((sum, coupon) => sum + coupon.used, 0);
  }
  get rate(): string {
    return this.claimed ? ((this.used / this.claimed) * 100).toFixed(1) : "0.0";
  }
  count(status: "all" | CouponStatus): number {
    return status === "all"
      ? this.coupons.length
      : this.coupons.filter((coupon) => couponStatus(coupon) === status).length;
  }
  countType(type: CouponType): number {
    return this.coupons.filter((coupon) => coupon.type === type).length;
  }
  usage(coupon: Coupon): number {
    return coupon.total
      ? Math.min(100, (coupon.claimed / coupon.total) * 100)
      : 0;
  }
  search(): void {
    this.applied = this.filterForm.getRawValue();
    this.resetPage();
  }
  resetFilters(): void {
    this.filterForm.reset({ query: "", type: "all" });
    this.applied = { query: "", type: "all" };
    this.status = "all";
    this.resetPage();
  }
  selectStatus(status: "all" | CouponStatus): void {
    this.status = status;
    this.resetPage();
  }
  resetPage(): void {
    this.pageIndex = 0;
    this.selected.clear();
  }
  paginate(event: PageEvent): void {
    this.pageIndex = event.pageIndex;
    this.pageSize = event.pageSize;
    this.selected.clear();
  }
  toggle(id: string): void {
    this.selected.has(id) ? this.selected.delete(id) : this.selected.add(id);
  }
  get allSelected(): boolean {
    return (
      !!this.visible.length &&
      this.visible.every((coupon) => this.selected.has(coupon.id))
    );
  }
  toggleAll(): void {
    if (this.allSelected) this.selected.clear();
    else this.visible.forEach((coupon) => this.selected.add(coupon.id));
  }
  edit(coupon?: Coupon, readonly = false): void {
    this.dialog
      .open(CouponDialogComponent, {
        width: "640px",
        maxWidth: "94vw",
        autoFocus: readonly ? "dialog" : "first-tabbable",
        data: { coupon, readonly },
      })
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe((saved) => {
        if (saved) {
          this.notify(coupon ? "优惠券已更新" : "优惠券创建成功");
          if (!coupon) this.resetFilters();
          this.load();
        }
      });
  }
  remove(coupons: Coupon[]): void {
    if (!coupons.length || this.busy) return;
    this.dialog
      .open(InfoDialogComponent, {
        width: "420px",
        data: {
          title:
            coupons.length > 1
              ? `删除这 ${coupons.length} 张优惠券？`
              : "删除这张优惠券？",
          message:
            coupons.length > 1
              ? "选中的优惠券将从列表中移除，删除后无法恢复。"
              : `“${coupons[0].name}”将从列表中移除，删除后无法恢复。`,
          confirm: "确认删除",
          danger: true,
        },
      })
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.busy = true;
        this.api
          .remove(coupons.map((coupon) => coupon.id))
          .pipe(
            takeUntil(this.destroy$),
            finalize(() => (this.busy = false)),
          )
          .subscribe({
            next: () => {
              this.notify("优惠券已删除");
              this.load();
            },
            error: (error: Error) => this.notify(error.message),
          });
      });
  }
  removeSelected(): void {
    this.remove(this.coupons.filter((coupon) => this.selected.has(coupon.id)));
  }
  toggleEnabled(coupon: Coupon): void {
    if (this.busy) return;
    this.busy = true;
    this.api
      .setEnabled(coupon.id, !coupon.enabled)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => (this.busy = false)),
      )
      .subscribe({
        next: () => {
          this.notify(coupon.enabled ? "优惠券已停用" : "优惠券已启用");
          this.load();
        },
        error: (error: Error) => this.notify(error.message),
      });
  }
  async copyCode(coupon: Coupon): Promise<void> {
    try {
      await navigator.clipboard.writeText(coupon.code);
      this.notify("优惠码已复制");
    } catch {
      this.notify("复制失败，请在优惠券详情中手动复制优惠码。");
    }
  }
  exportCsv(): void {
    const rows: (string | number)[][] = [
      [
        "名称",
        "优惠码",
        "类型",
        "优惠",
        "使用门槛",
        "开始日期",
        "结束日期",
        "发行总量",
        "已领取",
        "已核销",
        "状态",
      ],
      ...this.filtered.map((c) => [
        c.name,
        c.code,
        this.types[c.type],
        couponValue(c),
        c.minimum,
        c.startDate,
        c.endDate,
        c.total,
        c.claimed,
        c.used,
        this.statuses[couponStatus(c)],
      ]),
    ];
    const escape = (value: string | number): string => {
      const raw = String(value);
      return `"${(/^[=+@\-\t\r\n]/.test(raw) ? "'" + raw : raw).replace(/"/g, '""')}"`;
    };
    const url = URL.createObjectURL(
      new Blob(
        ["\uFEFF" + rows.map((row) => row.map(escape).join(",")).join("\r\n")],
        { type: "text/csv;charset=utf-8;" },
      ),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `优惠券列表-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.notify(`已导出 ${this.filtered.length} 张优惠券`);
  }
  help(): void {
    this.dialog.open(InfoDialogComponent, {
      width: "490px",
      data: {
        title: "用一点优惠，连接更多美好",
        message:
          "01  创建优惠\n点击「新建优惠券」，设置金额、门槛、有效期和发行量。\n\n02  找到所需\n按名称、优惠码或类型查询，切换标签查看不同状态。\n\n03  轻松管理\n编辑、停用或删除优惠券，也可以导出当前筛选结果。\n\n这里是纯前端演示工作台，所有修改仅保存在当前浏览器。登录账号：admin / admin123。",
      },
    });
  }
  private notify(message: string): void {
    this.snack.open(message, "知道了", { duration: 3500 });
  }
}

import { Component, OnDestroy, OnInit } from "@angular/core";
import { FormBuilder } from "@angular/forms";
import { ActivatedRoute } from "@angular/router";
import { MatDialog } from "@angular/material/dialog";
import { MatSnackBar } from "@angular/material/snack-bar";
import { PageEvent } from "@angular/material/paginator";
import {
  catchError,
  EMPTY,
  finalize,
  forkJoin,
  of,
  Subject,
  switchMap,
  takeUntil,
} from "rxjs";
import {
  Coupon,
  CouponStatus,
  CouponType,
  CouponFilter,
  CouponStatistics,
  couponValue,
  relativeDate,
  TYPE_LABELS,
  STATUS_LABELS,
} from "../../core/coupon.model";
import { CouponService } from "../../core/coupon.service";
import { CouponDialogComponent } from "./coupon-dialog.component";
import { downloadCsv } from "../../shared/csv";
import { InfoDialogComponent } from "../../shared/info-dialog.component";
@Component({
  selector: "app-coupons",
  templateUrl: "./coupons.component.html",
  styleUrls: ["./coupons.component.scss"],
})
export class CouponsComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();
  // 每次进入页面、查询、翻页或保存成功，都通过这个 Subject 触发一次加载。
  private reload$ = new Subject<void>();
  // coupons 只保存当前页。total 是符合筛选条件的总数，统计卡片则单独读取全库数据。
  coupons: Coupon[] = [];
  total = 0;
  stats?: CouponStatistics;

  loading = true;
  busy = false;
  error = "";

  overview = false;
  pageIndex = 0;
  pageSize = 6;
  selected = new Set<string>();
  // 区分“输入框里还没提交的内容”和“已经应用到列表的条件”，保证翻页和导出一致。
  applied: CouponFilter = { keyword: "", type: "all", status: "all" };
  filterForm = this.fb.nonNullable.group({
    query: [""],
    type: this.fb.nonNullable.control<CouponFilter["type"]>("all"),
  });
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
    { id: "all", label: "すべて" },
    { id: "active", label: "実施中" },
    { id: "scheduled", label: "開始前" },
    { id: "expired", label: "期限切れ" },
    { id: "paused", label: "停止中" },
  ];
  readonly typeList: CouponType[] = ["cash", "discount", "shipping"];

  getStatus = (coupon: Coupon) => coupon.status;
  getValue = couponValue;
  constructor(
    private fb: FormBuilder,
    private api: CouponService,

    private dialog: MatDialog,
    private snack: MatSnackBar,
    private route: ActivatedRoute,
  ) {}
  ngOnInit(): void {
    this.overview = this.route.snapshot.data["overview"] === true;
    this.reload$
      .pipe(
        // 快速切换状态时可能有多个请求在途。switchMap 取消上次订阅，
        // 保证表格最终显示最近一次查询的结果，防止慢响应覆盖新数据。
        switchMap(() => {
          this.loading = true;
          this.error = "";
          this.selected.clear();
          // forkJoin 并行发出请求，全部结束后一次更新视图。个人资料由外层 LayoutComponent 加载。
          // 概览页不需要明细。Material 的第一页索引为 0，接口的第一页页码为 1。
          return forkJoin({
            stats: this.api.statistics(),
            page: this.overview
              ? of(null)
              : this.api.list(this.applied, this.pageIndex + 1, this.pageSize),
          }).pipe(
            // 在本次请求内部捕获错误，外层的 reload$ 仍可继续接收“重新加载”事件。
            catchError((error: Error) => {
              this.error = error.message;
              return EMPTY;
            }),
            finalize(() => (this.loading = false)),
          );
        }),
        // 切换路由销毁组件时，同时取消事件监听和未完成的 HTTP 请求。
        takeUntil(this.destroy$),
      )
      .subscribe(({ stats, page }) => {
        this.stats = stats;
        if (page) {
          this.coupons = page.list;
          this.total = page.total;
          // 删除末页最后一张券后，服务器会返回新的最后一页，分页器要跟着回退。
          this.pageIndex = page.page - 1;
          this.pageSize = page.pageSize;
        }
      });
    this.load();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  load(): void {
    this.reload$.next();
  }

  get rate(): string {
    return this.stats?.claimed
      ? ((this.stats.used / this.stats.claimed) * 100).toFixed(1)
      : "0.0";
  }

  count(status: "all" | CouponStatus): number {
    if (!this.stats) return 0;
    return status === "all" ? this.stats.total : this.stats.byStatus[status];
  }

  countType(type: CouponType): number {
    return this.stats?.byType[type] ?? 0;
  }

  usage(coupon: Coupon): number {
    return coupon.total
      ? Math.min(100, (coupon.claimed / coupon.total) * 100)
      : 0;
  }
  search(): void {
    const { query, type } = this.filterForm.getRawValue();
    this.applied = { keyword: query.trim(), type, status: this.applied.status };
    this.resetPage();
  }
  resetFilters(): void {
    this.filterForm.reset({ query: "", type: "all" });
    this.applied = { keyword: "", type: "all", status: "all" };
    this.resetPage();
  }
  selectStatus(status: "all" | CouponStatus): void {
    this.applied = { ...this.applied, status };
    this.resetPage();
  }
  resetPage(): void {
    // 筛选条件变化后从第一页查询，避免沿用上一个条件下的页码。
    this.pageIndex = 0;
    this.load();
  }
  paginate(event: PageEvent): void {
    this.pageIndex = event.pageIndex;
    this.pageSize = event.pageSize;
    this.load();
  }
  toggle(id: string): void {
    this.selected.has(id) ? this.selected.delete(id) : this.selected.add(id);
  }
  get allSelected(): boolean {
    return (
      !!this.coupons.length &&
      this.coupons.every((coupon) => this.selected.has(coupon.id))
    );
  }
  toggleAll(): void {
    if (this.allSelected) this.selected.clear();
    else this.coupons.forEach((coupon) => this.selected.add(coupon.id));
  }
  edit(coupon?: Coupon): void {
    if (this.busy || this.loading) return;
    if (!coupon) {
      this.openEditor();
      return;
    }
    // 现在多个浏览器共用数据。打开编辑或详情前重新请求单条记录，防止显示旧列表的快照。
    this.busy = true;
    this.api
      .detail(coupon.id)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => (this.busy = false)),
      )
      .subscribe({
        next: (latest) => this.openEditor(latest),
        error: (error: Error) => {
          this.notify(error.message);
          this.load();
        },
      });
  }

  private openEditor(coupon?: Coupon): void {
    this.dialog
      .open(CouponDialogComponent, {
        width: "640px",
        maxWidth: "94vw",
        autoFocus: "first-tabbable",
        data: { coupon },
      })
      .afterClosed()
      .pipe(takeUntil(this.destroy$))
      .subscribe((saved) => {
        if (saved) {
          this.notify(
            coupon ? "クーポンを更新しました" : "クーポンを作成しました",
          );
          // 新增后清空筛选，让新券显示在第一页。编辑后保留筛选并刷新当前页。
          if (!coupon) this.resetFilters();
          else this.load();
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
              ? `選択した${coupons.length} 件のクーポンを削除しますか？`
              : "このクーポンを削除しますか？",
          message:
            coupons.length > 1
              ? "選択したクーポンは一覧から削除されます。削除後は復元できません。"
              : `「${coupons[0].name}」を一覧から削除します。削除後は復元できません。`,
          confirm: "削除する",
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
              this.notify("クーポンを削除しました");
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
          this.notify(
            coupon.enabled
              ? "クーポンを停止しました"
              : "クーポンを有効にしました",
          );
          this.load();
        },
        error: (error: Error) => this.notify(error.message),
      });
  }
  async copyCode(coupon: Coupon): Promise<void> {
    try {
      await navigator.clipboard.writeText(coupon.code);
      this.notify("クーポンコードをコピーしました");
    } catch {
      this.notify(
        "コピーできませんでした。クーポン詳細でコードを選択してコピーしてください。",
      );
    }
  }
  exportCsv(): void {
    if (this.busy || this.loading) return;
    this.busy = true;
    this.api
      .exportRows(this.applied)
      .pipe(
        takeUntil(this.destroy$),
        finalize(() => (this.busy = false)),
      )
      .subscribe({
        next: (coupons) => this.downloadCsv(coupons),
        error: (error: Error) => this.notify(error.message),
      });
  }

  // CSV 仍在浏览器中生成。此处的 coupons 是导出接口返回的全部匹配行。
  private downloadCsv(coupons: Coupon[]): void {
    const rows: (string | number)[][] = [
      [
        "名称",
        "クーポンコード",
        "種類",
        "割引内容",
        "最低購入金額",
        "開始日",
        "終了日",
        "発行上限",
        "取得済み",
        "利用済み",
        "ステータス",
      ],
      ...coupons.map((c) => [
        c.name,
        c.code,
        this.types[c.type],
        couponValue(c),
        c.minimum,
        c.startDate.replace(/-/g, "/"),
        c.endDate.replace(/-/g, "/"),
        c.total,
        c.claimed,
        c.used,
        this.statuses[c.status],
      ]),
    ];
    downloadCsv("クーポン一覧-" + relativeDate(0), rows);
    this.notify(`出力件数：${coupons.length} 件`);
  }
  private notify(message: string): void {
    this.snack.open(message, "閉じる", { duration: 3500 });
  }
}

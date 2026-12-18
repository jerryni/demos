import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
} from "@angular/core";
import { MatDialog } from "@angular/material/dialog";
import { MatSnackBar } from "@angular/material/snack-bar";
import { Subscription, finalize } from "rxjs";
import { OperationsService } from "../../core/operations.service";
import {
  Records,
  STATES,
  UserCoupon,
  UserStatus,
} from "../../core/operations.model";
import { downloadCsv } from "../csv";
import {
  Action,
  ActionDialogComponent,
  RecordDialogComponent,
} from "./record-dialog.component";

const emptyFilter = () => ({
  user: "",
  coupon: "",
  source: "",
  start: "",
  end: "",
});
@Component({
  selector: "app-ledger",
  templateUrl: "./ledger.component.html",
  styleUrls: ["./ledger.component.scss"],
})
export class LedgerComponent implements OnChanges, OnDestroy {
  // 父页面通过输入属性限定券和记录类型，操作成功时通知它刷新上方的统计数字。
  @Input() couponId = "";
  @Input() usedOnly = false;
  @Output() changed = new EventEmitter<void>();
  states = STATES;
  statuses = Object.keys(STATES) as UserStatus[];
  channels = [
    "クーポンセンター",
    "ホームのおすすめ",
    "商品詳細",
    "新規登録",
    "サポート発行",
    "サポート再発行",
  ];
  data?: Records;
  form = emptyFilter();
  applied = emptyFilter();
  status = "";
  error = "";
  loading = false;
  exporting = false;
  size = 10;
  private request?: Subscription;
  constructor(
    private api: OperationsService,
    private dialog: MatDialog,
    private snack: MatSnackBar,
  ) {}
  ngOnChanges() {
    this.load();
  }
  ngOnDestroy() {
    this.request?.unsubscribe();
  }
  query() {
    return {
      ...this.applied,
      couponId: this.couponId,
      status: this.usedOnly ? "used" : this.status,
    };
  }
  load(page = 1) {
    this.request?.unsubscribe();
    this.loading = true;
    this.error = "";
    this.request = this.api
      .records({ ...this.query(), page, pageSize: this.size })
      .pipe(finalize(() => (this.loading = false)))
      .subscribe({
        next: (data) => (this.data = data),
        error: (e: Error) => (this.error = e.message),
      });
  }
  search() {
    this.applied = { ...this.form };
    this.load();
  }
  reset() {
    this.form = emptyFilter();
    this.status = "";
    this.search();
  }
  detail(row: UserCoupon) {
    this.dialog
      .open(RecordDialogComponent, {
        data: row,
        width: "510px",
        maxWidth: "94vw",
      })
      .afterClosed()
      .subscribe((action) => {
        if (action) this.action(action, row);
      });
  }
  action(action: Action, row?: UserCoupon) {
    this.dialog
      .open(ActionDialogComponent, {
        data: {
          action,
          row,
          initialUser: /^U\d{5}$/i.test(this.applied.user)
            ? this.applied.user
            : "",
        },
        width: "480px",
        maxWidth: "94vw",
      })
      .afterClosed()
      .subscribe((saved?: UserCoupon) => {
        if (!saved) return;
        this.snack.open("操作が完了しました · " + saved.userId, "閉じる", {
          duration: 3200,
        });
        if (action === "issue" || action === "reissue") {
          this.form = { ...emptyFilter(), user: saved.userId };
          this.status = "";
          this.search();
        } else this.load(this.data?.page);
        this.changed.emit();
      });
  }
  export() {
    this.exporting = true;
    this.api
      .exportRecords(this.query())
      .pipe(finalize(() => (this.exporting = false)))
      .subscribe({
        next: (rows) =>
          downloadCsv(this.usedOnly ? "利用履歴" : "取得履歴", [
            [
              "発行ID",
              "クーポンID",
              "ユーザーID",
              "電話番号",
              "クーポン",
              "経路",
              "ステータス",
              "取得日時",
              "有効期限",
              "注文番号",
              "利用日時",
              "割引額",
              "支払額",
            ],
            ...rows.map((r) => [
              r.id,
              r.couponId,
              r.userId,
              r.phone,
              r.name,
              r.source,
              STATES[r.status],
              new Date(r.claimedAt).toLocaleString("ja-JP", {
                timeZone: "Asia/Tokyo",
                hour12: false,
              }),
              r.expires.replace(/-/g, "/"),
              r.order?.id || "",
              r.usedAt
                ? new Date(r.usedAt).toLocaleString("ja-JP", {
                    timeZone: "Asia/Tokyo",
                    hour12: false,
                  })
                : "",
              r.usedAt ? r.order!.saving : "",
              r.usedAt ? r.order!.paid : "",
            ]),
          ]),
        error: (e: Error) => this.snack.open(e.message, "閉じる"),
      });
  }
}

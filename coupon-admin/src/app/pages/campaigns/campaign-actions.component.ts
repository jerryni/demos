import { Component, EventEmitter, Input, Output } from "@angular/core";
import { MatDialog } from "@angular/material/dialog";
import { MatSnackBar } from "@angular/material/snack-bar";
import { finalize } from "rxjs";
import { OperationsService } from "../../core/operations.service";
import { Campaign } from "../../core/operations.model";
import { InfoDialogComponent } from "../../shared/info-dialog.component";
import { relativeDate } from "../../core/coupon.model";

// 列表和详情共用同一套操作。子组件只发出结果，父组件自行决定刷新列表还是跳转。
@Component({
  selector: "app-campaign-actions",
  templateUrl: "./campaign-actions.component.html",
  styles: [
    ":host{display:inline-flex;align-items:center;gap:8px}.more{display:inline-grid;place-items:center;padding:0;width:30px;height:30px}.actions{gap:4px}.actions a,.actions button{min-width:0;font-size:12px}.actions a{padding:0 8px}.stop{color:#93512b}",
  ],
})
export class CampaignActionsComponent {
  @Input() item!: Campaign;
  @Input() detail = false;
  @Output() changed = new EventEmitter<void>();
  @Output() removed = new EventEmitter<void>();
  busy = false;
  today = relativeDate(0);
  constructor(
    private dialog: MatDialog,
    private api: OperationsService,
    private snack: MatSnackBar,
  ) {}
  get online() {
    return this.item.state === "online";
  }
  get canToggle() {
    return this.item.endDate >= this.today;
  }
  get analysisParams() {
    // 与活动分析的单次 366 天上限保持一致。未来的活动也可以直接跳转查看空报表。
    const start = [
      this.item.startDate,
      this.item.firstClaimDate || this.today,
      this.today,
    ].sort()[0];
    return {
      campaignId: this.item.id,
      start: start < relativeDate(-365) ? relativeDate(-365) : start,
    };
  }
  toggle() {
    const action = this.online ? "停止" : "公開";
    const message = this.online
      ? "新規発行を停止します。取得済みのクーポンは有効期限まで利用できます。"
      : (this.item.startDate > this.today
          ? this.item.startDate.replace(/-/g, "/") + "に自動で開始します。"
          : "すぐに開始します。") +
        (this.item.couponIds.length
          ? "発行にはクーポンの有効期間、対象者、配布経路の条件を満たす必要があります。"
          : "クーポンを紐付けると発行できるようになります。");
    this.confirm(action, message, () => {
      this.busy = true;
      this.api
        .toggleCampaign(this.item)
        .pipe(finalize(() => (this.busy = false)))
        .subscribe({
          next: () => {
            this.notify("キャンペーンを" + action + "しました");
            this.changed.emit();
          },
          error: (e: Error) => {
            this.notify(e.message);
            this.changed.emit();
          },
        });
    });
  }
  remove() {
    if (this.item.claimed) {
      this.notify(
        "取得履歴があるため削除できません。配布を終了する場合は停止してください。",
      );
      return;
    }
    if (this.online && this.canToggle) {
      this.notify("先にキャンペーンを停止してください。");
      return;
    }
    if (this.item.couponIds.length) {
      this.notify("先にクーポンの紐付けを解除してください。");
      return;
    }
    this.confirm("削除", "削除したキャンペーンは復元できません。", () => {
      this.busy = true;
      this.api
        .deleteCampaign(this.item)
        .pipe(finalize(() => (this.busy = false)))
        .subscribe({
          next: () => {
            this.notify("キャンペーンを削除しました");
            this.removed.emit();
          },
          error: (e: Error) => {
            this.notify(e.message);
            this.changed.emit();
          },
        });
    });
  }
  private confirm(action: string, message: string, accept: () => void) {
    this.dialog
      .open(InfoDialogComponent, {
        width: "440px",
        data: {
          title: "「" + this.item.name + "」を" + action + "しますか？",
          message,
          confirm: action + "する",
          danger: action === "削除",
        },
      })
      .afterClosed()
      .subscribe((ok) => {
        if (ok) accept();
      });
  }
  private notify(message: string) {
    this.snack.open(message, "閉じる", { duration: 4000 });
  }
}

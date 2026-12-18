import { Component, Inject } from "@angular/core";
import { MAT_DIALOG_DATA, MatDialogRef } from "@angular/material/dialog";
import { finalize, forkJoin } from "rxjs";
import { OperationsService } from "../../core/operations.service";
import { CouponService } from "../../core/coupon.service";
import { STATES, UserCoupon, allowsIssue } from "../../core/operations.model";
import { Coupon } from "../../core/coupon.model";

@Component({
  selector: "app-record-dialog",
  templateUrl: "./record-dialog.component.html",
})
export class RecordDialogComponent {
  states = STATES;
  constructor(@Inject(MAT_DIALOG_DATA) public r: UserCoupon) {}
}

export const ACTIONS = {
  issue: "手動発行",
  void: "無効化",
  reissue: "再発行",
  lock: "注文をシミュレート",
  pay: "決済をシミュレート",
  cancel: "注文をキャンセル",
};
export type Action = keyof typeof ACTIONS;
@Component({
  selector: "app-action-dialog",
  templateUrl: "./action-dialog.component.html",
})
export class ActionDialogComponent {
  labels = ACTIONS;
  choices: Coupon[] = [];
  error = "";
  busy = false;
  reason = "";
  userId = this.data.row?.userId || "";
  couponId = "";
  // 发券和补发都需要选择可用模板。补发仍与原用户关联，不能在表单中换人。
  choosing = this.data.action === "issue" || this.data.action === "reissue";
  constructor(
    @Inject(MAT_DIALOG_DATA)
    public data: { action: Action; row?: UserCoupon; initialUser: string },
    private ref: MatDialogRef<ActionDialogComponent>,
    private api: OperationsService,
    coupons: CouponService,
  ) {
    if (!this.userId) this.userId = data.initialUser;
    if (this.choosing)
      forkJoin({
        rows: coupons.exportRows({
          keyword: "",
          status: "active",
          type: "all",
        }),
        campaigns: this.api.campaigns(),
      }).subscribe({
        next: ({ rows, campaigns }) => {
          this.choices = rows.filter(
            (c) =>
              c.total > c.claimed &&
              allowsIssue(
                campaigns.find((a) => a.id === c.campaignId),
                "サポート発行",
              ),
          );
          if (this.choices.some((c) => c.id === data.row?.couponId))
            this.couponId = data.row!.couponId;
          if (!this.choices.length)
            this.error =
              "発行できるクーポンがありません。キャンペーン、配布経路、残数をご確認ください。";
        },
        error: (e: Error) => (this.error = e.message),
      });
    if (!this.choosing && data.action !== "void")
      this.reason = "ローカルデモ · " + this.labels[data.action];
  }
  save() {
    if (this.busy) return;
    this.busy = this.ref.disableClose = true;
    this.api
      .action(this.data.action, this.data.row?.id || "", {
        reason: this.reason.trim(),
        userId: this.userId.trim().toUpperCase(),
        couponId: this.couponId,
      })
      .pipe(finalize(() => (this.busy = this.ref.disableClose = false)))
      .subscribe({
        next: (row) => this.ref.close(row),
        error: (e: Error) => (this.error = e.message),
      });
  }
}

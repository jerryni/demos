import { Component, Inject } from "@angular/core";
import { MAT_DIALOG_DATA } from "@angular/material/dialog";
@Component({
  selector: "app-info-dialog",
  template: `<div class="dialog-heading">
      <span class="dialog-symbol"
        ><app-icon [name]="data.danger ? 'trash' : 'help'"></app-icon></span
      ><button mat-icon-button mat-dialog-close aria-label="ダイアログを閉じる">
        <app-icon name="close"></app-icon>
      </button>
    </div>
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content
      ><p class="info-body">{{ data.message }}</p></mat-dialog-content
    ><mat-dialog-actions align="end"
      ><button mat-stroked-button mat-dialog-close *ngIf="data.confirm">
        キャンセル</button
      ><button
        mat-flat-button
        [color]="data.danger ? 'warn' : 'primary'"
        [mat-dialog-close]="true"
      >
        {{ data.confirm || "閉じる" }}
      </button></mat-dialog-actions
    >`,
  styles: [
    ":host{display:block;padding:20px 8px 12px}.dialog-heading{display:flex;justify-content:space-between;align-items:center;padding:0 16px}.dialog-symbol{width:40px;height:40px;background:#f1f5ee;border-radius:12px;display:grid;place-items:center;color:#54714b}.info-body{white-space:pre-line;line-height:1.9;font-size:13px;color:#6c776f;margin:0}.mat-mdc-dialog-actions{padding:20px 16px 8px}",
  ],
})
export class InfoDialogComponent {
  constructor(
    @Inject(MAT_DIALOG_DATA)
    public data: {
      title: string;
      message: string;
      confirm?: string;
      danger?: boolean;
    },
  ) {}
}

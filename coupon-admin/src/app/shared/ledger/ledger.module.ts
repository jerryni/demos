import { NgModule } from "@angular/core";
import { SharedModule } from "../shared.module";
import { LedgerComponent } from "./ledger.component";
import {
  RecordDialogComponent,
  ActionDialogComponent,
} from "./record-dialog.component";

// 同一张明细表在用户券页、模板详情的领取记录和核销记录中复用。
@NgModule({
  imports: [SharedModule],
  declarations: [LedgerComponent, RecordDialogComponent, ActionDialogComponent],
  exports: [LedgerComponent],
})
export class LedgerModule {}

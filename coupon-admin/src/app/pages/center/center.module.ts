import { NgModule } from "@angular/core";
import { RouterModule } from "@angular/router";
import { DragDropModule } from "@angular/cdk/drag-drop";
import { SharedModule } from "../../shared/shared.module";
import { CenterComponent } from "./center.component";
import { PhoneComponent } from "./phone.component";

@NgModule({
  declarations: [CenterComponent, PhoneComponent],
  imports: [
    SharedModule,
    DragDropModule,
    RouterModule.forChild([{ path: "", component: CenterComponent }]),
  ],
})
// 拖拽指令由 DragDropModule 提供，只有领券中心依赖它。
export class CenterModule {}

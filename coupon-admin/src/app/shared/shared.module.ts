import { NgModule } from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule, ReactiveFormsModule } from "@angular/forms";
import { RouterModule } from "@angular/router";
import { MaterialModule } from "./material.module";
import { ChartComponent } from "./chart.component";
import { IconComponent } from "./icon.component";
import { InfoDialogComponent } from "./info-dialog.component";

// 每个非独立组件只能声明一次。图标、弹窗放在这里声明，其他功能模块通过 imports 复用。
// exports 决定使用 SharedModule 的模板能看见什么。根注入器里的服务不需要在此重复提供。
const common = [
  CommonModule,
  FormsModule,
  ReactiveFormsModule,
  RouterModule,
  MaterialModule,
];
@NgModule({
  imports: common,
  declarations: [IconComponent, InfoDialogComponent, ChartComponent],
  exports: [...common, IconComponent, InfoDialogComponent, ChartComponent],
})
export class SharedModule {}

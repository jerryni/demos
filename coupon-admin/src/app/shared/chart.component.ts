import {
  AfterViewInit,
  Component,
  ElementRef,
  Input,
  OnChanges,
  OnDestroy,
  NgZone,
} from "@angular/core";
import type { ECharts, EChartsCoreOption } from "echarts/core";

// 容器只负责渲染、缩放和销毁。图表数据由父组件 [options] 传入。
// 动态导入让登录页和列表页不必下载图表库。
@Component({
  selector: "app-chart",
  template: "",
  host: { role: "img", "[attr.aria-label]": "label" },
  styles: [":host{display:block;width:100%;min-width:0;height:258px}"],
})
export class ChartComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() options: EChartsCoreOption = {};
  @Input() label = "";
  private chart?: ECharts;
  private observer?: ResizeObserver;
  private destroyed = false;
  constructor(
    private el: ElementRef<HTMLElement>,
    private zone: NgZone,
  ) {}
  async ngAfterViewInit() {
    const { initChart } = await import("./charts");
    if (this.destroyed) return;
    this.zone.runOutsideAngular(() => {
      this.chart = initChart(this.el.nativeElement);
      this.ngOnChanges();
      this.observer = new ResizeObserver(() => this.chart?.resize());
      this.observer.observe(this.el.nativeElement);
    });
  }
  ngOnChanges() {
    this.chart?.setOption(this.options, true);
  }
  ngOnDestroy() {
    this.destroyed = true;
    this.observer?.disconnect();
    this.chart?.dispose();
  }
}

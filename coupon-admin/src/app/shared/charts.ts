import * as echarts from "echarts/core";
import { LineChart, BarChart, FunnelChart, PieChart } from "echarts/charts";
import {
  TooltipComponent,
  GridComponent,
  LegendComponent,
} from "echarts/components";
import { SVGRenderer } from "echarts/renderers";

echarts.use([
  LineChart,
  BarChart,
  FunnelChart,
  PieChart,
  TooltipComponent,
  GridComponent,
  LegendComponent,
  SVGRenderer,
]);
export function initChart(el: HTMLElement) {
  return echarts.init(el, undefined, { renderer: "svg" });
}

import { Day } from "../core/operations.model";
export const palette = [
  "#47764a",
  "#d89447",
  "#81afa2",
  "#8c89ac",
  "#cbb777",
  "#af7768",
  "#6e90b4",
];
// richText 在 SVG 内绘制提示，券名等用户输入不会被当成 HTML。
export const theme = {
  color: palette,
  animation: false,
  textStyle: { fontFamily: "inherit", fontSize: 12, color: "#5f705b" },
  tooltip: { renderMode: "richText", confine: true },
};
export function trend(days: Day[]) {
  return {
    ...theme,
    tooltip: { ...theme.tooltip, trigger: "axis" },
    legend: {
      top: 6,
      right: 8,
      icon: "roundRect",
      itemWidth: 14,
      itemHeight: 5,
    },
    grid: { top: 48, left: 6, bottom: 8, right: 20, containLabel: true },
    xAxis: {
      type: "category",
      boundaryGap: false,
      data: days.map((d) => d.date.slice(5).replace("-", "/")),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: "#e5ebe2" } },
      axisLabel: { color: "#697965", hideOverlap: true },
    },
    yAxis: {
      type: "value",
      minInterval: 1,
      splitLine: { lineStyle: { color: "#e7ece3", type: "dashed" } },
    },
    series: ["取得枚数", "利用枚数"].map((name, i) => ({
      name,
      type: "line",
      smooth: 0.24,
      symbol: "circle",
      showSymbol: days.length <= 7,
      symbolSize: 6,
      lineStyle: { width: 2.5 },
      areaStyle: { opacity: i ? 0.05 : 0.09 },
      data: days.map((d) => (i ? d.used : d.claimed)),
    })),
  };
}

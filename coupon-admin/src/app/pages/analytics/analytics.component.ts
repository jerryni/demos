import { Component, OnDestroy, OnInit } from "@angular/core";
import { ActivatedRoute } from "@angular/router";
import { finalize, Subscription } from "rxjs";
import { relativeDate } from "../../core/coupon.model";
import { Performance } from "../../core/operations.model";
import { OperationsService } from "../../core/operations.service";
import { downloadCsv } from "../../shared/csv";
import { trend, theme, palette } from "../../shared/trend";

const ranks = {
  rate: "利用率",
  claimed: "取得枚数",
  saving: "割引額",
  gmv: "利用時の売上",
};
type Sort = keyof typeof ranks;
@Component({
  selector: "app-analytics",
  templateUrl: "./analytics.component.html",
  styleUrls: ["./analytics.component.scss"],
})
export class AnalyticsComponent implements OnInit, OnDestroy {
  campaigns$ = this.api.campaigns();
  form = { campaignId: "", start: relativeDate(-29), end: relativeDate(0) };
  applied = { ...this.form };
  range = 30;
  today = relativeDate(0);
  rank: Sort = "rate";
  ranks = ranks;
  data?: Performance;
  line = {};
  pie = {};
  funnel = {};
  bars = {};
  loading = true;
  error = "";
  private request?: Subscription;
  constructor(
    private api: OperationsService,
    private route: ActivatedRoute,
  ) {}
  ngOnInit() {
    // 活动详情页通过 URL 带来要分析的活动，刷新浏览器仍能定位到相同报表。
    const query = this.route.snapshot.queryParamMap;
    this.form.campaignId = query.get("campaignId") || "";
    if (this.form.campaignId) {
      this.range = 0;
      this.form.start = query.get("start") || this.form.start;
    }
    this.load();
  }
  ngOnDestroy() {
    this.request?.unsubscribe();
  }
  preset(days: number) {
    this.range = days;
    this.form.start = relativeDate(1 - days);
    this.form.end = this.today;
    this.load();
  }
  load() {
    this.request?.unsubscribe();
    if (
      !this.form.start ||
      !this.form.end ||
      this.form.start > this.form.end ||
      this.form.end > this.today
    ) {
      this.loading = false;
      this.error = "終了日が本日以前になるよう期間を設定してください。";
      return;
    }
    this.error = "";
    this.loading = true;
    this.applied = { ...this.form };
    this.request = this.api
      .analytics(this.applied)
      .pipe(finalize(() => (this.loading = false)))
      .subscribe({
        next: (data) => {
          this.data = data;
          this.draw(data);
        },
        error: (e: Error) => (this.error = e.message),
      });
  }
  // 从同一个报表响应构建四张图和明细，切换排行仅需在本地重新排序。
  draw(d: Performance) {
    this.line = trend(d.days);
    this.pie = {
      ...theme,
      legend: {
        bottom: 0,
        left: "center",
        icon: "circle",
        itemWidth: 9,
        itemGap: 10,
      },
      series: [
        {
          type: "pie",
          radius: ["43%", "66%"],
          center: ["50%", "38%"],
          label: { show: false },
          itemStyle: { borderWidth: 3, borderColor: "#fff", borderRadius: 4 },
          tooltip: { formatter: "{b}  {c} 枚 ({d}%)" },
          data: d.channels,
        },
      ],
    };
    const stages = ["表示", "訪問", "取得", "注文", "決済"];
    this.funnel = {
      ...theme,
      color: ["#dce8d5", "#b8d4b3", "#87b293", "#598965", "#3b6745"],
      series: [
        {
          type: "funnel",
          left: "3%",
          top: 10,
          bottom: 10,
          width: "90%",
          gap: 5,
          minSize: "22%",
          sort: "none",
          itemStyle: { borderRadius: 4 },
          label: { position: "inside", formatter: "{b}   {c}", fontSize: 12 },
          data: d.funnel.map((value, i) => ({
            value,
            name: stages[i],
            label: { color: i < 3 ? "#203d24" : "white" },
          })),
        },
      ],
    };
    this.drawBars();
  }
  drawBars() {
    const rows = [...(this.data?.items || [])]
      .filter((i) => i.claimed)
      .sort((a, b) => b[this.rank] - a[this.rank])
      .slice(0, 10);
    const suffix =
      this.rank === "rate" ? "%" : this.rank === "claimed" ? " 枚" : " 円";
    this.bars = {
      ...theme,
      grid: { top: 4, left: 100, right: 84, bottom: 4 },
      xAxis: { type: "value", show: false },
      yAxis: {
        type: "category",
        inverse: true,
        data: rows.map((r) => r.name),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { width: 92, overflow: "truncate", interval: 0 },
      },
      series: [
        {
          type: "bar",
          name: ranks[this.rank],
          barMaxWidth: 14,
          itemStyle: { borderRadius: [0, 5, 5, 0] },
          label: {
            show: true,
            position: "right",
            formatter: "{c}" + suffix,
            color: "#465a40",
          },
          data: rows.map((r, i) => ({
            value: r[this.rank],
            itemStyle: { color: i ? palette[2] : palette[0] },
          })),
        },
      ],
    };
  }
  export() {
    const d = this.data;
    if (!d) return;
    const { start, end, campaignId } = this.applied;
    downloadCsv("キャンペーン分析-" + start + "-" + end, [
      [
        "キャンペーンID",
        "取得開始日",
        "取得終了日",
        "取得者数",
        "取得枚数",
        "利用枚数",
        "割引額",
        "利用時の売上",
      ],
      [
        campaignId || "すべて",
        start.replace(/-/g, "/"),
        end.replace(/-/g, "/"),
        d.summary.people,
        d.summary.claimed,
        d.summary.used,
        d.summary.saving,
        d.summary.gmv,
      ],
      [],
      [
        "クーポン名",
        "クーポンID",
        "取得枚数",
        "利用枚数",
        "利用率",
        "割引額",
        "利用時の売上",
      ],
      ...d.items.map((i) => [
        i.name,
        i.id,
        i.claimed,
        i.used,
        i.rate + "%",
        i.saving,
        i.gmv,
      ]),
      [],
      ["取得日", "取得枚数", "利用済み"],
      ...d.days.map((t) => [t.date.replace(/-/g, "/"), t.claimed, t.used]),
      [],
      ["経路", "取得枚数"],
      ...d.channels.map((c) => [c.name, c.value]),
    ]);
  }
}

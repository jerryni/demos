import { Component, OnInit, OnDestroy } from "@angular/core";
import { Subscription, finalize } from "rxjs";
import { OperationsService } from "../../core/operations.service";
import {
  Campaign,
  AUDIENCES,
  CAMPAIGN_STATES,
} from "../../core/operations.model";

@Component({
  selector: "app-campaign-list",
  templateUrl: "./campaign-list.component.html",
  styleUrls: ["./campaign-list.component.scss"],
})
export class CampaignListComponent implements OnInit, OnDestroy {
  all: Campaign[] = [];
  filtered: Campaign[] = [];
  matching: Campaign[] = [];
  scopes = AUDIENCES;
  labels = CAMPAIGN_STATES;
  tabs = [
    { key: "", title: "すべてのキャンペーン" },
    ...Object.entries(this.labels).map(([key, title]) => ({ key, title })),
  ];
  icons = ["gift", "spark", "percent", "ticket"];
  keyword = "";
  scope = "";
  channel = "";
  state = "";
  page = 0;
  size = 8;
  loading = true;
  error = "";
  budget = 0;
  spent = 0;
  activeCount = 0;
  private sub?: Subscription;
  constructor(private api: OperationsService) {}
  ngOnInit() {
    this.load();
  }
  ngOnDestroy() {
    this.sub?.unsubscribe();
  }
  load() {
    this.sub?.unsubscribe();
    this.loading = true;
    this.error = "";
    this.sub = this.api
      .campaigns()
      .pipe(finalize(() => (this.loading = false)))
      .subscribe({
        next: (items) => {
          this.all = items;
          this.activeCount = items.filter((c) => c.status === "active").length;
          this.budget = items.reduce((sum, c) => sum + c.budget, 0);
          this.spent = items.reduce((sum, c) => sum + c.spent, 0);
          this.search(false);
        },
        error: (e: Error) => (this.error = e.message),
      });
  }
  // 活动数量较少，直接在已加载的集合中筛选。标签数随关键字、人群和渠道变化，顶部统计保留全局口径。
  search(first = true) {
    const key = this.keyword.trim().normalize("NFKC").toLowerCase();
    this.matching = this.all.filter(
      (c) =>
        (!key ||
          c.name.normalize("NFKC").toLowerCase().includes(key) ||
          c.id.normalize("NFKC").toLowerCase().includes(key)) &&
        (!this.scope || this.scope === c.scope) &&
        (!this.channel || c.channels.includes(this.channel)),
    );
    this.filtered = this.matching.filter(
      (c) => !this.state || c.status === this.state,
    );
    this.page = first
      ? 0
      : Math.min(
          this.page,
          Math.max(0, Math.ceil(this.filtered.length / this.size) - 1),
        );
  }
  count(key: string) {
    return key
      ? this.matching.filter((c) => c.status === key).length
      : this.matching.length;
  }
  reset() {
    this.keyword = this.state = this.scope = this.channel = "";
    this.search();
  }
}

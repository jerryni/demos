import { Component, OnDestroy, HostListener } from "@angular/core";
import { NavigationEnd, Router } from "@angular/router";
import { MatDialog } from "@angular/material/dialog";
import { filter, Subscription } from "rxjs";
import { AuthService, UserProfile } from "../core/auth.service";
import { CouponService } from "../core/coupon.service";
import { InfoDialogComponent } from "../shared/info-dialog.component";

@Component({
  selector: "app-layout",
  templateUrl: "./layout.component.html",
  styleUrls: ["./layout.component.scss"],
})
export class LayoutComponent implements OnDestroy {
  links = [
    { title: "ダッシュボード", url: "/overview", icon: "grid" },
    { title: "キャンペーン管理", url: "/campaigns", icon: "megaphone" },
    { title: "クーポン管理", url: "/coupons", icon: "ticket" },
    { title: "発行履歴", url: "/user-coupons", icon: "user" },
    { title: "クーポンセンター", url: "/coupon-center", icon: "gift" },
    { title: "キャンペーン分析", url: "/analytics", icon: "chart" },
  ];
  today = new Date();
  profile?: UserProfile;
  mobileMenu = false;
  pageTitle = "";
  total$ = this.coupons.total$;
  private subscriptions = new Subscription();
  constructor(
    public auth: AuthService,
    private coupons: CouponService,
    private router: Router,
    private dialog: MatDialog,
  ) {
    // 布局在子页面之间保持挂载。每次导航成功时更新面包屑，避免根据初始 URL 写死标题。
    this.subscriptions.add(
      router.events
        .pipe(filter((event) => event instanceof NavigationEnd))
        .subscribe(() => {
          const path = router.url.split("?")[0];
          this.pageTitle = path.startsWith("/campaigns/")
            ? path.endsWith("/edit") || path.endsWith("/new")
              ? "キャンペーン設定"
              : "キャンペーン詳細"
            : path.startsWith("/coupons/")
              ? "クーポン詳細"
              : this.links.find((l) => l.url === path)?.title || "管理画面";
          this.mobileMenu = false;
        }),
    );
    this.subscriptions.add(
      auth.profile().subscribe({
        next: (user) => (this.profile = user),
        error: () => (this.pageTitle = "ページを再読み込みしてください"),
      }),
    );
  }
  @HostListener("document:keydown.escape") close() {
    this.mobileMenu = false;
  }
  ngOnDestroy() {
    this.subscriptions.unsubscribe();
  }
  help() {
    this.dialog.open(InfoDialogComponent, {
      width: "460px",
      data: {
        title: "クーポン管理の使い方",
        message:
          "「キャンペーン管理」で予算、対象者、期間、配布経路、クーポンを設定し、公開します。\n\n「クーポン管理」でクーポン名を選ぶと、取得状況や利用実績、操作履歴を確認できます。\n\n「クーポンセンター」で掲載内容を保存して公開すると、公開中の画面で取得を試せます。\n\n「発行履歴」でユーザーIDを検索し、詳細画面から注文・決済・キャンセルを試せます。「キャンペーン分析」では取得日ごとの実績を確認できます。",
      },
    });
  }
}

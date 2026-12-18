import { Component, OnDestroy, OnInit } from "@angular/core";
import { FormBuilder, Validators } from "@angular/forms";
import { ActivatedRoute, Router } from "@angular/router";
import { MatDialog } from "@angular/material/dialog";
import { MatSnackBar } from "@angular/material/snack-bar";
import { finalize, forkJoin, Subscription } from "rxjs";
import { CouponService } from "../../core/coupon.service";
import {
  Coupon,
  relativeDate,
  STATUS_LABELS,
  couponValue,
} from "../../core/coupon.model";
import {
  Campaign,
  CampaignInput,
  AUDIENCES,
} from "../../core/operations.model";
import { OperationsService } from "../../core/operations.service";
import { InfoDialogComponent } from "../../shared/info-dialog.component";

@Component({
  selector: "app-campaign-editor",
  templateUrl: "./campaign-editor.component.html",
  styleUrls: ["./campaign-editor.component.scss"],
})
export class CampaignEditorComponent implements OnInit, OnDestroy {
  private sub = new Subscription();
  current?: Campaign;
  copyId = this.route.snapshot.queryParamMap.get("copy");
  title = "キャンペーンを作成";
  loading = true;
  saving = false;
  error = "";
  loadError = "";
  coupons: Coupon[] = [];
  campaigns = new Map<string, Campaign>();
  selected = new Set<string>();
  keyword = "";
  onlySelected = false;
  scopes = AUDIENCES;
  status = STATUS_LABELS;
  value = couponValue;
  // 一个响应式表单服务于新建、编辑和复制。非空表单 reset 后能回到初始值。
  form = this.fb.nonNullable.group({
    name: [
      "",
      [
        Validators.required,
        Validators.maxLength(40),
        Validators.pattern(/.*\S.*/),
      ],
    ],
    startDate: [relativeDate(0), Validators.required],
    endDate: [relativeDate(30), Validators.required],
    scope: this.fb.nonNullable.control<Campaign["scope"]>("all"),
    budget: [
      10000,
      [Validators.required, Validators.min(1), Validators.max(100000000)],
    ],
    description: ["", Validators.maxLength(300)],
    center: true,
    service: true,
  });
  get f() {
    return this.form.controls;
  }
  get channels() {
    return [
      this.f.center.value ? "クーポンセンター" : "",
      this.f.service.value ? "サポート発行" : "",
    ].filter(Boolean);
  }
  get filtered() {
    const q = this.keyword.trim().normalize("NFKC").toLowerCase();
    return this.coupons.filter(
      (c) =>
        (!this.onlySelected || this.selected.has(c.id)) &&
        [c.name, c.id, c.code].some((v) =>
          v.normalize("NFKC").toLowerCase().includes(q),
        ),
    );
  }
  get moved() {
    return this.coupons.filter(
      (c) =>
        this.selected.has(c.id) &&
        c.campaignId &&
        c.campaignId !== this.current?.id,
    );
  }
  get detached() {
    return this.coupons.filter(
      (c) => c.campaignId === this.current?.id && !this.selected.has(c.id),
    );
  }
  get cancelLink() {
    return this.current ? ["/campaigns", this.current.id] : ["/campaigns"];
  }
  constructor(
    private fb: FormBuilder,
    private route: ActivatedRoute,
    private router: Router,
    private api: OperationsService,
    private couponApi: CouponService,
    private dialog: MatDialog,
    private snack: MatSnackBar,
  ) {}
  ngOnInit() {
    // valueChanges 在表单字段被修改时触发。用户开始修正输入后，清掉上一次提交的错误，
    // 字段旁的提示仍由 Angular 的校验器决定。组件销毁时用 sub 统一取消订阅。
    this.sub.add(this.form.valueChanges.subscribe(() => (this.error = "")));
    this.load();
  }
  ngOnDestroy() {
    this.sub.unsubscribe();
  }
  load() {
    const id = this.route.snapshot.paramMap.get("id");
    this.loading = true;
    this.loadError = "";
    this.title = id
      ? "キャンペーンを編集"
      : this.copyId
        ? "キャンペーンを複製"
        : "キャンペーンを作成";
    this.sub.add(
      // forkJoin 等待两次 HTTP 请求都完成，再把活动和模板合并回填，避免先后顺序影响选中项。
      forkJoin({
        campaigns: this.api.campaigns(),
        coupons: this.couponApi.exportRows({
          keyword: "",
          type: "all",
          status: "all",
        }),
      })
        .pipe(finalize(() => (this.loading = false)))
        .subscribe({
          next: ({ campaigns, coupons }) => {
            this.campaigns = new Map(campaigns.map((c) => [c.id, c]));
            this.coupons = coupons;
            const sourceId = id || this.copyId;
            if (!sourceId) return;
            const c = this.campaigns.get(sourceId);
            if (!c) {
              this.loadError =
                "キャンペーンが見つかりません。削除された可能性があります。";
              return;
            }
            this.form.patchValue({
              name: id ? c.name : c.name.slice(0, 35) + "（コピー）",
              budget: c.budget,
              scope: c.scope,
              description: c.description,
              center: c.channels.includes("クーポンセンター"),
              service: c.channels.includes("サポート発行"),
            });
            // 复制重设日期且不移动原券，只有编辑时才把旧关联选中。
            if (id) {
              this.current = c;
              this.selected = new Set(c.couponIds);
              this.form.patchValue({
                startDate: c.startDate,
                endDate: c.endDate,
              });
              this.coupons.sort(
                (a, b) =>
                  Number(this.selected.has(b.id)) -
                  Number(this.selected.has(a.id)),
              );
            }
          },
          error: (e: Error) => (this.loadError = e.message),
        }),
    );
  }
  select(id: string) {
    // 关联券存在 Set 中，勾选时不会触发表单的 valueChanges。
    this.error = "";
    this.selected.has(id) ? this.selected.delete(id) : this.selected.add(id);
  }
  save(publish = false) {
    if (this.saving) return;
    this.form.markAllAsTouched();
    this.error = "";
    const { name, startDate, endDate, scope, budget, description } =
      this.form.getRawValue();
    const state = publish ? "online" : this.current?.state || "draft";
    if (this.form.invalid || !Number.isInteger(budget)) {
      this.error =
        "名前、期間、予算を確認してください。予算は円単位の整数で入力します。";
      return;
    }
    if (endDate < startDate) {
      this.error = "終了日は開始日以降にしてください。";
      return;
    }
    if (!this.channels.length) {
      this.error = "配布経路を1つ以上選択してください。";
      return;
    }
    if (
      state === "online" &&
      endDate < relativeDate(0) &&
      endDate !== this.current?.endDate
    ) {
      this.error = "終了日を本日以降に設定してください。";
      return;
    }
    const input: CampaignInput = {
      name: name.trim(),
      description,
      startDate,
      endDate,
      scope,
      budget,
      state,
      channels: this.channels,
      couponIds: [...this.selected],
    };
    const warnings: string[] = [];
    if (this.moved.length)
      warnings.push(
        this.moved.map((c) => c.name).join("、") +
          " を元のキャンペーンからこのキャンペーンに移動します。",
      );
    if (this.detached.length)
      warnings.push(
        this.detached.map((c) => c.name).join("、") +
          " の紐付けを解除し、新規発行を停止します。",
      );
    if (this.moved.length || this.detached.length)
      warnings.push(
        "下書きでも保存時に紐付けが変更されます。取得済みのクーポンと履歴は保持されます。",
      );
    if (this.current && budget <= this.current.spent)
      warnings.push(
        "すでに新しい予算の上限に達しているため、新規発行を停止します。",
      );
    if (!warnings.length) {
      this.submit(input);
      return;
    }
    this.sub.add(
      this.dialog
        .open(InfoDialogComponent, {
          width: "470px",
          data: {
            title: "設定を変更しますか？",
            message: warnings.join("\n"),
            confirm: "保存する",
          },
        })
        .afterClosed()
        .subscribe((ok) => {
          if (ok) this.submit(input);
        }),
    );
  }
  private submit(input: CampaignInput) {
    this.saving = true;
    // 一并提交加载时看到的归属。服务端可据此检查另一窗口是否刚刚调整了同一张券。
    const owners = Object.fromEntries(
      this.coupons.map((c) => [c.id, c.campaignId]),
    );
    this.sub.add(
      this.api
        .saveCampaign(input, owners, this.current)
        .pipe(finalize(() => (this.saving = false)))
        .subscribe({
          next: (item) => {
            this.snack.open(
              item.state === "draft"
                ? "下書きを保存しました"
                : "キャンペーンを保存しました",
              "閉じる",
              { duration: 2600 },
            );
            void this.router.navigate(["/campaigns", item.id], {
              replaceUrl: true,
            });
          },
          error: (e: Error) => (this.error = e.message),
        }),
    );
  }
}

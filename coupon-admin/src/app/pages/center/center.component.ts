import { Component, OnInit, OnDestroy } from "@angular/core";
import { FormBuilder } from "@angular/forms";
import { MatSnackBar } from "@angular/material/snack-bar";
import { MatDialog } from "@angular/material/dialog";
import { CdkDragDrop } from "@angular/cdk/drag-drop";
import { finalize, forkJoin, Subscription } from "rxjs";
import { InfoDialogComponent } from "../../shared/info-dialog.component";
import { CouponService } from "../../core/coupon.service";
import { OperationsService } from "../../core/operations.service";
import { Coupon, STATUS_LABELS, couponValue } from "../../core/coupon.model";
import {
  Campaign,
  allowsIssue,
  CenterConfig,
  Placement,
  Versions,
} from "../../core/operations.model";

@Component({
  selector: "app-center",
  templateUrl: "./center.component.html",
  styleUrls: ["./center.component.scss"],
})
export class CenterComponent implements OnInit, OnDestroy {
  versions?: Versions;
  preview?: CenterConfig;
  live = false;
  dirty = false;
  busy = false;
  uploading = false;
  error = "";
  newCategory = "";
  selection = "";
  expanded = "";
  coupons = new Map<string, Coupon>();
  campaigns = new Map<string, Campaign>();
  campaignAvailable(c: Coupon) {
    return allowsIssue(this.campaigns.get(c.campaignId), "クーポンセンター");
  }
  statuses = STATUS_LABELS;
  value = couponValue;
  private sub = new Subscription();
  // FormArray 中的一组控件就是一个投放位。上下架仅改变 online，不修改 Coupon.enabled。
  form = this.fb.nonNullable.group({
    title: "",
    subtitle: "",
    banner: "",
    categories: this.fb.nonNullable.control<string[]>([]),
    items: this.fb.array<ReturnType<CenterComponent["group"]>>([]),
  });
  get items() {
    return this.form.controls.items;
  }
  get categories() {
    return this.form.controls.categories.value;
  }
  get available() {
    const ids = new Set(
      this.items.controls.map((group) => group.controls.couponId.value),
    );
    return [...this.coupons.values()].filter((c) => !ids.has(c.id));
  }
  constructor(
    private fb: FormBuilder,
    private ops: OperationsService,
    private api: CouponService,
    private dialog: MatDialog,
    private snack: MatSnackBar,
  ) {}
  private group(item: Placement) {
    return this.fb.nonNullable.group({ ...item });
  }
  ngOnInit() {
    // getRawValue 会生成一份普通对象。预览子组件只读取这份数据，不直接操作父表单。
    this.sub.add(
      this.form.valueChanges.subscribe(() => {
        this.preview = this.form.getRawValue();
        this.dirty = true;
        this.live = false;
        this.error = "";
      }),
    );
    this.load();
  }
  ngOnDestroy() {
    this.sub.unsubscribe();
  }
  private list() {
    return this.api.exportRows({ keyword: "", type: "all", status: "all" });
  }
  load() {
    this.error = "";
    this.sub.add(
      forkJoin({
        versions: this.ops.center(),
        coupons: this.list(),
        campaigns: this.ops.campaigns(),
      }).subscribe({
        next: ({ versions, coupons, campaigns }) => {
          this.campaigns = new Map(campaigns.map((c) => [c.id, c]));
          this.coupons = new Map(coupons.map((c) => [c.id, c]));
          this.versions = versions;
          const draft = versions.draft;
          this.items.clear({ emitEvent: false });
          draft.items.forEach((item) =>
            this.items.push(this.group(item), { emitEvent: false }),
          );
          this.form.setValue(draft, { emitEvent: false });
          this.preview = this.form.getRawValue();
          this.dirty = false;
        },
        error: (e: Error) => (this.error = e.message),
      }),
    );
  }
  addCategory() {
    const name = this.newCategory.trim();
    if (!name || this.categories.includes(name) || name === "すべて") {
      this.notify("未使用のカテゴリ名を入力してください");
      return;
    }
    this.form.controls.categories.setValue([...this.categories, name]);
    this.newCategory = "";
  }
  removeCategory(name: string) {
    if (
      this.categories.length === 1 ||
      this.items.value.some((i) => i.category === name)
    ) {
      this.notify(
        "カテゴリは1つ以上必要です。削除する前に対象クーポンを移動してください。",
      );
      return;
    }
    this.form.controls.categories.setValue(
      this.categories.filter((t) => t !== name),
    );
  }
  add() {
    const c = this.coupons.get(this.selection);
    if (!c) return;
    this.items.push(
      this.group({
        couponId: c.id,
        category: this.categories[0],
        online: true,
        scope: "all",
        start: c.startDate,
        end: c.endDate,
        limit: 1,
        daily: 1,
      }),
    );
    this.expanded = c.id;
    this.selection = "";
  }
  drop(event: CdkDragDrop<unknown>) {
    this.move(event.previousIndex, event.currentIndex);
  }
  move(from: number, to: number) {
    if (to < 0 || to >= this.items.length || from === to) return;
    // 移动已有 FormGroup，保留用户还没保存的表单值。只在插入后发出一次变化。
    const row = this.items.at(from);
    this.items.removeAt(from, { emitEvent: false });
    this.items.insert(to, row);
  }
  image(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (
      file.size > 512 * 1024 ||
      !["image/png", "image/jpeg", "image/webp"].includes(file.type)
    ) {
      this.notify("512 KB以下のPNG、JPEG、WebP画像を選択してください");
      return;
    }
    this.uploading = true;
    const reader = new FileReader();
    reader.onload = () => {
      this.form.controls.banner.setValue(String(reader.result));
      this.uploading = false;
    };
    reader.onerror = () => {
      this.uploading = false;
      this.notify("画像を読み込めませんでした");
    };
    reader.readAsDataURL(file);
  }
  save(publish: boolean) {
    if (!this.form.controls.title.value.trim()) {
      this.notify("ページタイトルを入力してください");
      return;
    }
    const invalid = this.items
      .getRawValue()
      .find(
        (i) =>
          !i.start ||
          !i.end ||
          i.end < i.start ||
          !Number.isInteger(i.limit) ||
          i.limit < 1 ||
          i.limit > 999 ||
          !Number.isInteger(i.daily) ||
          i.daily < 1 ||
          i.daily > i.limit,
      );
    if (invalid) {
      this.expanded = invalid.couponId;
      this.notify(
        "掲載期間と取得上限を確認してください。1日の上限は1人あたりの上限以下にしてください。",
      );
      return;
    }
    if (!publish) {
      this.submit(false);
      return;
    }
    this.dialog
      .open(InfoDialogComponent, {
        width: "430px",
        data: {
          title: "クーポンセンターを公開しますか？",
          message:
            "現在の並び順、対象者、取得上限が公開中のページに反映されます。",
          confirm: "公開する",
        },
      })
      .afterClosed()
      .subscribe((ok) => {
        if (ok) this.submit(true);
      });
  }
  private submit(publish: boolean) {
    if (!this.versions || this.busy) return;
    this.busy = true;
    this.error = "";
    const value = this.form.getRawValue();
    this.sub.add(
      this.ops
        .saveCenter(value, this.versions.version, publish)
        .pipe(finalize(() => (this.busy = false)))
        .subscribe({
          next: (versions) => {
            this.versions = versions;
            this.live = publish;
            this.dirty = false;
            this.notify(
              publish
                ? "クーポンセンターを公開しました"
                : "下書きを保存しました。公開中の内容は変更されません。",
            );
          },
          error: (e: Error) => (this.error = e.message),
        }),
    );
  }
  claim(input: { userId: string; couponId: string }) {
    if (this.busy || !this.live) return;
    this.busy = true;
    this.sub.add(
      this.ops
        .claim(input.userId, input.couponId)
        .pipe(finalize(() => (this.busy = false)))
        .subscribe({
          next: (result) => {
            if (this.versions)
              this.versions.counts = {
                ...this.versions.counts,
                [input.userId + "-" + input.couponId]: result.counts,
              };
            this.notify(
              input.userId +
                " クーポンを取得しました。発行履歴で確認できます。",
            );
            const c = this.coupons.get(input.couponId)!;
            this.coupons = new Map(this.coupons).set(c.id, {
              ...c,
              claimed: result.claimed,
            });
          },
          error: (e: Error) => this.notify(e.message),
        }),
    );
  }
  notify(message: string) {
    this.snack.open(message, "閉じる", { duration: 4000 });
  }
}

import { Component, Inject } from "@angular/core";
import {
  AbstractControl,
  FormBuilder,
  ValidationErrors,
  Validators,
} from "@angular/forms";
import { MAT_DIALOG_DATA, MatDialogRef } from "@angular/material/dialog";
import { finalize, tap } from "rxjs";
import {
  Coupon,
  CouponInput,
  CouponType,
  relativeDate,
  TYPE_LABELS,
} from "../../core/coupon.model";
import { OperationsService } from "../../core/operations.service";
import { CouponService } from "../../core/coupon.service";
function businessRules(control: AbstractControl): ValidationErrors | null {
  const v = control.value;
  if (v.startDate && v.endDate && v.endDate < v.startDate)
    return { dateOrder: true };
  if (v.type === "cash" && v.minimum > 0 && v.minimum < v.value)
    return { threshold: true };
  return null;
}
@Component({
  selector: "app-coupon-dialog",
  templateUrl: "./coupon-dialog.component.html",
  styleUrls: ["./coupon-dialog.component.scss"],
})
export class CouponDialogComponent {
  readonly types = TYPE_LABELS;
  // async 管道负责订阅活动列表，关闭弹窗后自动取消订阅。
  campaigns$ = this.operations.campaigns().pipe(
    tap((items) => {
      // 没有默认活动时允许暂不关联，服务端会禁止未关联的券发放。
      const selected = this.form.controls.campaignId;
      if (!items.some((item) => item.id === selected.value))
        selected.setValue("");
    }),
  );
  saving = false;
  error = "";
  form = this.fb.nonNullable.group(
    {
      campaignId: [
        this.data.coupon?.campaignId ?? this.data.campaignId ?? "daily",
      ],
      name: [
        this.data.coupon?.name || "",
        [
          Validators.required,
          Validators.maxLength(30),
          Validators.pattern(/.*\S.*/),
        ],
      ],
      code: [
        this.data.coupon?.code || "",
        [Validators.required, Validators.pattern(/^[A-Za-z0-9_-]{3,24}$/)],
      ],
      type: [
        this.data.coupon?.type || ("cash" as CouponType),
        Validators.required,
      ],
      value: [this.data.coupon?.value ?? 200],
      minimum: [
        this.data.coupon?.minimum ?? 990,
        [
          Validators.required,
          Validators.min(0),
          Validators.max(999999),
          Validators.pattern(/^\d+$/),
        ],
      ],
      total: [
        this.data.coupon?.total ?? 1000,
        [
          Validators.required,
          Validators.min(
            Math.max(1, this.data.copy ? 0 : this.data.coupon?.claimed || 0),
          ),
          Validators.max(10000000),
          Validators.pattern(/^\d+$/),
        ],
      ],
      startDate: [
        this.data.coupon?.startDate || relativeDate(0),
        Validators.required,
      ],
      endDate: [
        this.data.coupon?.endDate || relativeDate(30),
        Validators.required,
      ],
      enabled: [this.data.coupon?.enabled ?? true],
      description: [
        this.data.coupon?.description || "",
        Validators.maxLength(200),
      ],
    },
    { validators: businessRules },
  );
  constructor(
    private fb: FormBuilder,
    @Inject(MAT_DIALOG_DATA)
    public data: {
      campaignId?: string;
      coupon?: Coupon;
      copy?: boolean;
      readonly?: boolean;
    },
    private operations: OperationsService,
    private api: CouponService,
    private ref: MatDialogRef<CouponDialogComponent>,
  ) {
    this.updateType();
    if (data.copy) {
      // 复制时复用现有表单字段，清空唯一优惠码和历史领取量约束。
      this.form.patchValue({
        name: this.form.controls.name.value.slice(0, 25) + "（コピー）",
        code: "",
        startDate: relativeDate(0),
        endDate: relativeDate(30),
      });
    }
    if (data.readonly) this.form.disable();
  }
  updateType(): void {
    const { type, value } = this.form.controls;
    value.setValidators(
      type.value === "shipping"
        ? []
        : [
            Validators.required,
            // 日元和减免百分比均按整数输入。15 表示减免 15%，即顾客支付原价的 85%。
            Validators.min(1),
            Validators.pattern(/^\d+$/),
            Validators.max(type.value === "discount" ? 99 : 999999),
          ],
    );
    value.updateValueAndValidity();
  }
  typeChanged(): void {
    this.form.controls.value.setValue(
      this.form.controls.type.value === "discount"
        ? 15
        : this.form.controls.type.value === "cash"
          ? 200
          : 0,
    );
    this.updateType();
  }
  save(): void {
    if (this.saving || this.data.readonly) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.error = "";
    this.saving = true;
    this.ref.disableClose = true;
    const raw = this.form.getRawValue();
    // 表单只提交用户能编辑的字段，避免把页面缓存的领取量、核销量写回服务器。
    // 编辑时把 ID 单独交给 Service 拼入 URL，新建时没有 ID，由 Express 分配。
    const coupon: CouponInput = {
      ...raw,
      value: raw.type === "shipping" ? 0 : raw.value,
    };
    this.api
      .save(coupon, this.data.copy ? undefined : this.data.coupon?.id)
      .pipe(
        finalize(() => {
          this.saving = false;
          this.ref.disableClose = false;
        }),
      )
      .subscribe({
        next: (saved) => this.ref.close(saved),
        error: (error: Error) => (this.error = error.message),
      });
  }
}

import { Component, Inject } from "@angular/core";
import {
  AbstractControl,
  FormBuilder,
  ValidationErrors,
  Validators,
} from "@angular/forms";
import { MAT_DIALOG_DATA, MatDialogRef } from "@angular/material/dialog";
import { finalize } from "rxjs";
import {
  Coupon,
  CouponType,
  relativeDate,
  TYPE_LABELS,
} from "../../core/coupon.model";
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
  saving = false;
  error = "";
  form = this.fb.nonNullable.group(
    {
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
      value: [this.data.coupon?.value ?? 20],
      minimum: [
        this.data.coupon?.minimum ?? 99,
        [Validators.required, Validators.min(0), Validators.max(999999)],
      ],
      total: [
        this.data.coupon?.total ?? 1000,
        [
          Validators.required,
          Validators.min(Math.max(1, this.data.coupon?.claimed || 0)),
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
    public data: { coupon?: Coupon; readonly?: boolean },
    private api: CouponService,
    private ref: MatDialogRef<CouponDialogComponent>,
  ) {
    this.updateType();
    if (data.readonly) this.form.disable();
  }
  updateType(): void {
    const { type, value } = this.form.controls;
    value.setValidators(
      type.value === "shipping"
        ? []
        : [
            Validators.required,
            Validators.min(type.value === "discount" ? 0.1 : 0.01),
            Validators.max(type.value === "discount" ? 9.9 : 999999),
          ],
    );
    value.updateValueAndValidity();
  }
  typeChanged(): void {
    this.form.controls.value.setValue(
      this.form.controls.type.value === "discount"
        ? 8.5
        : this.form.controls.type.value === "cash"
          ? 20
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
    const coupon: Coupon = {
      ...raw,
      value: raw.type === "shipping" ? 0 : raw.value,
      id: this.data.coupon?.id || "",
      claimed: this.data.coupon?.claimed || 0,
      used: this.data.coupon?.used || 0,
      createdAt: this.data.coupon?.createdAt || "",
    };
    this.api
      .save(coupon)
      .pipe(
        finalize(() => {
          this.saving = false;
          this.ref.disableClose = false;
        }),
      )
      .subscribe({
        next: () => this.ref.close(true),
        error: (error: Error) => (this.error = error.message),
      });
  }
}

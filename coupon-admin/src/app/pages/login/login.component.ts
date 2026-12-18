import { Component } from "@angular/core";
import { FormBuilder, Validators } from "@angular/forms";
import { Router } from "@angular/router";
import { finalize } from "rxjs";
import { AuthService } from "../../core/auth.service";
@Component({
  selector: "app-login",
  templateUrl: "./login.component.html",
  styleUrls: ["./login.component.scss"],
})
export class LoginComponent {
  hidePassword = true;
  loading = false;
  error = "";
  form = this.fb.nonNullable.group({
    username: ["admin", Validators.required],
    password: ["admin123", Validators.required],
    remember: [true],
  });
  constructor(
    private fb: FormBuilder,
    private auth: AuthService,
    private router: Router,
  ) {
    if (this.auth.authenticated) void this.router.navigateByUrl("/coupons");
  }
  submit(): void {
    if (this.form.invalid || this.loading) {
      this.form.markAllAsTouched();
      return;
    }
    this.error = "";
    this.loading = true;
    const value = this.form.getRawValue();
    // 订阅后才发出 POST /api/auth/login。成功并保存 Token 后再跳转，
    // 密码错误时停留在表单。finalize 在成功和失败时都会恢复登录按钮。
    this.auth
      .login(value.username, value.password, value.remember)
      .pipe(finalize(() => (this.loading = false)))
      .subscribe({
        next: () => void this.router.navigateByUrl("/coupons"),
        error: (error: Error) => (this.error = error.message),
      });
  }
}

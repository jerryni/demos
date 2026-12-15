import { Injectable } from "@angular/core";
import { CanActivate, Router, UrlTree } from "@angular/router";
import { map, Observable, timer } from "rxjs";
interface Session {
  username: string;
  expiresAt: number;
}
@Injectable({ providedIn: "root" })
export class AuthService {
  private readonly key = "coupon-admin.session.v1";
  constructor(private router: Router) {}
  get authenticated(): boolean {
    try {
      const raw =
        sessionStorage.getItem(this.key) || localStorage.getItem(this.key);
      const session: Session | null = raw ? JSON.parse(raw) : null;
      return (
        !!session &&
        session.username === "admin" &&
        session.expiresAt > Date.now()
      );
    } catch {
      return false;
    }
  }
  login(
    username: string,
    password: string,
    remember: boolean,
  ): Observable<void> {
    return timer(650).pipe(
      map(() => {
        if (username.trim() !== "admin" || password !== "admin123")
          throw new Error("账号或密码不正确，请检查后重试。");
        const session: Session = {
          username: "admin",
          expiresAt: Date.now() + (remember ? 7 : 1) * 86400000,
        };
        try {
          localStorage.removeItem(this.key);
          sessionStorage.removeItem(this.key);
          (remember ? localStorage : sessionStorage).setItem(
            this.key,
            JSON.stringify(session),
          );
        } catch {
          throw new Error("浏览器未允许本地存储，请开启后重试。");
        }
      }),
    );
  }
  logout(): void {
    localStorage.removeItem(this.key);
    sessionStorage.removeItem(this.key);
    void this.router.navigateByUrl("/login");
  }
}
@Injectable({ providedIn: "root" })
export class AuthGuard implements CanActivate {
  constructor(
    private auth: AuthService,
    private router: Router,
  ) {}
  canActivate(): boolean | UrlTree {
    return this.auth.authenticated || this.router.createUrlTree(["/login"]);
  }
}

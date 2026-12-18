import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { CanActivate, Router, UrlTree } from "@angular/router";
import { map, Observable, timeout } from "rxjs";
import { ApiResponse } from "./api.model";
import { Session, SessionService } from "./session.service";

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  role: string;
}

@Injectable({ providedIn: "root" })
export class AuthService {
  // HttpClientModule 在根模块中注册了 HttpClient，构造函数直接请求它的实例。
  constructor(
    private http: HttpClient,
    private sessions: SessionService,
    private router: Router,
  ) {}

  get authenticated(): boolean {
    // 这个判断只用于控制前端路由，Express 每次收到受保护的请求还会验证 Token。
    const session = this.sessions.read();
    return !!session && session.expiresAt > Date.now();
  }

  login(
    username: string,
    password: string,
    remember: boolean,
  ): Observable<void> {
    // HttpClient 会把对象序列化成 JSON。登录组件调用 subscribe() 后才真正发送请求。
    // 账号密码是否正确、会话何时到期都由 mock/routes/auth.js 决定。
    return this.http
      .post<ApiResponse<Session>>("/api/auth/login", {
        username,
        password,
        remember,
      })
      .pipe(
        // save 返回 void。如果浏览器拒绝写入，异常会传到登录页的 error 回调。
        map((response) => this.sessions.save(response.data, remember)),
      );
  }

  profile(): Observable<UserProfile> {
    // Token 由拦截器统一添加，页面只接收显示昵称和角色需要的资料。
    return this.http
      .get<ApiResponse<UserProfile>>("/api/auth/profile")
      .pipe(map((response) => response.data));
  }

  logout(): void {
    // 先发请求，让拦截器仍能读到本次 Token。即使服务离线也允许退出本机登录。
    const token = this.sessions.read()?.token;
    const finish = () => {
      if (this.sessions.read()?.token !== token) return;
      this.sessions.clear();
      void this.router.navigateByUrl("/login", { replaceUrl: true });
    };
    this.http
      .post<ApiResponse<null>>("/api/auth/logout", {})
      .pipe(timeout(5000))
      .subscribe({ next: finish, error: finish });
  }
}

@Injectable({ providedIn: "root" })
export class AuthGuard implements CanActivate {
  constructor(
    private auth: AuthService,
    private router: Router,
  ) {}

  // 在同一个后台外壳中跳转子路由也要检查会话是否已经超时。
  canActivateChild(): boolean | UrlTree {
    return this.canActivate();
  }
  canActivate(): boolean | UrlTree {
    // 本机没有可用凭证，直接让路由跳转。服务端提前撤销的凭证由拦截器处理 401。
    return this.auth.authenticated || this.router.createUrlTree(["/login"]);
  }
}

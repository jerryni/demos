import { Injectable } from "@angular/core";
import {
  HttpErrorResponse,
  HttpEvent,
  HttpHandler,
  HttpInterceptor,
  HttpRequest,
} from "@angular/common/http";
import { MatDialog } from "@angular/material/dialog";
import { Router } from "@angular/router";
import { catchError, Observable, throwError } from "rxjs";
import { SessionService } from "./session.service";

/**
 * 拦截器像一层公共的请求处理逻辑。所有 HttpClient 请求都经过这里，
 * 组件就不必为每个 GET、POST 重复拼接登录凭证、翻译网络错误。
 * 用 @Injectable() 让 Angular 注入它的依赖，再在 AppModule 注册到拦截器列表。
 */
@Injectable()
export class ApiInterceptor implements HttpInterceptor {
  constructor(
    private sessions: SessionService,
    private router: Router,
    private dialogs: MatDialog,
  ) {}

  intercept(
    req: HttpRequest<unknown>,
    next: HttpHandler,
  ): Observable<HttpEvent<unknown>> {
    // 只处理本项目的相对路径，避免把 Token 发送给第三方地址或静态资源。
    if (!req.url.startsWith("/api/")) return next.handle(req);

    const isLogin = req.url === "/api/auth/login";
    const token = isLogin ? undefined : this.sessions.read()?.token;
    // HttpRequest 是不可变对象。clone 保留原请求，只替换指定的请求头。
    const request = token
      ? req.clone({ setHeaders: { Authorization: "Bearer " + token } })
      : req;

    return next.handle(request).pipe(
      catchError((error: HttpErrorResponse) => {
        // 登录时的 401 表示密码错误，交给登录表单展示。其他 401 表示需要重新登录。
        // 并发请求可能先后返回 401，不要用旧请求的错误清掉刚刚建立的新会话。
        if (
          error.status === 401 &&
          !isLogin &&
          this.sessions.read()?.token === token
        ) {
          this.sessions.clear();
          this.dialogs.closeAll();
          void this.router.navigateByUrl("/login", { replaceUrl: true });
        }
        // error.error 是后端返回的 JSON。代理连接失败时也可能收到纯文本或没有响应。
        const message =
          error.error?.message ||
          (error.status === 0 || error.status >= 500
            ? "サーバーに接続できません。モックサーバーの起動を確認してください。"
            : "処理に失敗しました。しばらくしてからもう一度お試しください。");
        // 继续沿 Observable 的错误通道传递，页面原有的 subscribe({ error }) 仍然生效。
        return throwError(() => new Error(message));
      }),
    );
  }
}

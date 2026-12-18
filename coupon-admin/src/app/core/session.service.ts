import { Injectable } from "@angular/core";

// Token 是服务端生成的临时凭证，expiresAt 是过期时刻（毫秒时间戳）。
// 仅保存凭证和过期时间，账号密码不会写入浏览器存储。
export interface Session {
  token: string;
  expiresAt: number;
}

/**
 * AuthService 负责发请求，SessionService 只负责在浏览器存取登录凭证。
 * 拦截器也要读取 Token，单独抽出这层后，它就无需再依赖发 HTTP 请求的服务。
 */
@Injectable({ providedIn: "root" })
export class SessionService {
  // 使用新的版本号，避免把旧版只有 username 的模拟登录记录当成有效 Token。
  private readonly key = "coupon-admin.session.v2";

  read(): Session | null {
    try {
      const raw =
        sessionStorage.getItem(this.key) || localStorage.getItem(this.key);
      if (!raw) return null;
      const session: Session = JSON.parse(raw);
      if (
        typeof session?.token !== "string" ||
        !session.token ||
        !Number.isFinite(session.expiresAt)
      ) {
        return null;
      }
      return session;
    } catch {
      // 浏览器禁用存储或手动改坏了 JSON 时，回到未登录状态。
      return null;
    }
  }

  save(session: Session, remember: boolean): void {
    try {
      this.clear();
      // 记住我时允许重开浏览器继续登录，未勾选时只在当前标签页会话内保存。
      const storage = remember ? localStorage : sessionStorage;
      storage.setItem(this.key, JSON.stringify(session));
    } catch {
      throw new Error("ブラウザのストレージを有効にしてください。");
    }
  }

  clear(): void {
    sessionStorage.removeItem(this.key);
    localStorage.removeItem(this.key);
  }
}

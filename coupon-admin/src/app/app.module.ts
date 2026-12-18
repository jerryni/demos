/**
 * AppModule：本项目的「根模块」，负责把整个 Angular 应用需要的功能组织起来。
 *
 * 这个项目采用 Angular 15 的 NgModule 写法。阅读本文件时，可以先关注四项配置：
 * 1. declarations：哪些组件、指令、管道属于这个模块？
 * 2. imports：这个模块要使用哪些其他模块提供的能力？
 * 3. providers：需要依赖注入时，Angular 应该如何提供服务或配置对象？
 * 4. bootstrap：应用启动时，首先创建哪个根组件？
 *
 * 本项目的启动关系：
 * main.ts 调用 bootstrapModule(AppModule)
 *   → Angular 读取这里的 @NgModule 配置
 *   → 创建 bootstrap 中的 AppComponent，挂载到 index.html 的 <app-root>
 *   → 路由把登录页或管理页显示在根组件的 <router-outlet> 中。
 */

// NgModule 是 Angular 提供的装饰器，用 @NgModule({...}) 为一个类声明模块配置。
import { NgModule, LOCALE_ID, DEFAULT_CURRENCY_CODE } from "@angular/core";

// BrowserModule 提供在浏览器中运行应用所需的基础能力。
// 它还导出了 CommonModule，让模板可以使用 *ngIf、*ngFor、date、number 等指令/管道。
// BrowserModule 放在根模块中；以后拆分普通功能模块时，通常在功能模块中导入 CommonModule。
import { BrowserModule } from "@angular/platform-browser";

// HttpClientModule 提供发送 HTTP 请求的 HttpClient。
// HTTP_INTERCEPTORS 是 Angular 查找拦截器时使用的标识，配合下面的 providers 生效。
import { HttpClientModule, HTTP_INTERCEPTORS } from "@angular/common/http";
import { ApiInterceptor } from "./core/http.interceptor";

// 启用 Angular 动画支持。本项目的 Material 弹窗、菜单等组件会用到相关能力。
import { BrowserAnimationsModule } from "@angular/platform-browser/animations";

// 这里只在根模块装配一次路由，业务路由由对应的懒加载模块管理。
import { AppRoutingModule } from "./app-routing.module";
import { LayoutComponent } from "./layout/layout.component";
import { SharedModule } from "./shared/shared.module";

// 注册语言/地区数据的函数，供 Angular 的日期、数字、货币等格式化功能使用。
import { registerLocaleData, DATE_PIPE_DEFAULT_OPTIONS } from "@angular/common";

// Angular 内置的日语地区数据。这里仅导入日语版本，不会引入其他语言包。
import ja from "@angular/common/locales/ja";

// Material 分页器的国际化配置类，集中管理「每页」「下一页」等文字。
// 稍后会创建它的实例，并通过 providers 提供给应用中的分页器。
import { MatPaginatorIntl } from "@angular/material/paginator";

// 根组件：整个应用的最外层组件，本项目的模板内容是 <router-outlet>。
import { AppComponent } from "./app.component";

// 登录页面组件负责收集账号、密码，再由 AuthService 发起登录请求。
import { LoginComponent } from "./pages/login/login.component";

// 注册地区数据后，还要在下面的 providers 里指定 ja-JP，Angular 的管道才会默认按日本习惯格式化。
// 这两步不会自动翻译按钮、表单和校验提示。界面文案以及 Express 返回的消息都直接使用日语。
registerLocaleData(ja);

/**
 * 创建一个使用日文文字的分页器配置对象。
 *
 * 这是一个普通函数；在后面的 providers 中，它会被登记为「工厂函数」。
 * 当 Angular 需要提供 MatPaginatorIntl 时，会调用它取得配置对象。
 * 函数后面的「: MatPaginatorIntl」是 TypeScript 返回值类型，说明返回什么对象。
 */
function paginatorIntl(): MatPaginatorIntl {
  // 先创建 Material 默认的分页文字配置，再按项目需要修改其中的属性。
  const intl = new MatPaginatorIntl();

  // 页容量选择框旁的文字，例如「表示件数 6」。
  // 这里只修改文字；每页多少条、可选哪些条数，配置在 coupons.component.html 中。
  intl.itemsPerPageLabel = "表示件数";

  // 翻页按钮的提示文字，同时也是屏幕阅读器可以读取的无障碍标签。
  intl.nextPageLabel = "次のページ";
  intl.previousPageLabel = "前のページ";
  intl.firstPageLabel = "最初のページ";
  intl.lastPageLabel = "最後のページ";

  // 覆盖默认的范围文字生成函数，例如显示「1–6件 / 全12件」。
  // page：当前页索引，从 0 开始；第一页是 0，第二页是 1。
  // size：每页显示多少条；length：当前查询结果的总条数。
  //
  // length === 0 ? ... : ... 是三元表达式：没有数据时返回前者，否则返回后者。
  // 起始序号 = page * size + 1，因为用户看到的条目序号从 1 开始。
  // 结束序号用 Math.min 限制，避免最后一页不足 size 条时显示超出总数的序号。
  // 例如 page=1、size=6、length=10，结果为「7–10件 / 全10件」。
  // 反引号中的 ${...} 是模板字符串，可以把计算结果插入文字中。
  // 此函数只生成文字。组件把页码转成从 1 开始，真正的分页由 Express 执行。
  intl.getRangeLabel = (page, size, length) =>
    length === 0
      ? "0件"
      : `${page * size + 1}–${Math.min((page + 1) * size, length)}件 / 全${length}件`;

  // 把配置好的对象交给 Angular，后续分页器就可以使用这些日文标签。
  return intl;
}

// @NgModule({...}) 中的对象是模块的「元数据」，用于告诉 Angular 如何组织这个模块。
// 文件顶部的 import 只是把类/函数引入当前文件；下面的配置才声明它们在 Angular 中的用途。
@NgModule({
  // declarations：声明「属于本模块」的组件、指令、管道，本项目这里全部是组件。
  // 声明后，这些组件的模板会纳入本模块的编译范围，并可以相互使用各自的选择器。
  // 本项目这些组件采用非 standalone 写法，同一个组件只能声明在一个 NgModule 中。
  // 服务和其他 NgModule 不放这里：服务通过依赖注入提供，模块放入 imports。
  declarations: [
    // 应用外壳，提供路由页面的显示位置。
    AppComponent,
    // 登录页和管理后台外壳是两个根路由入口。其他页面由各自的功能模块声明。
    LoginComponent,
    LayoutComponent,
  ],

  // imports：导入其他模块，使用它们导出的组件、指令、管道以及提供的相关能力。
  // 例如只有引入 ReactiveFormsModule，模板才能识别 [formGroup]、formControlName。
  // 在这种 NgModule 写法中，仅在文件顶部写 import，并不能完成模板依赖的配置。
  imports: [
    // 浏览器运行环境及常用模板功能。
    BrowserModule,
    // 在根模块导入一次，AuthService 和 CouponService 就可以注入同一个 HttpClient。
    HttpClientModule,
    // Angular 动画支持。
    BrowserAnimationsModule,
    // SharedModule 导出表单、Material、图标等公共模板依赖。
    SharedModule,
    // 路由表移到单独文件，详见 RouterModule.forRoot 和子模块的 forChild。
    AppRoutingModule,
  ],

  // providers：配置 Angular 的依赖注入（DI），即由 Angular 管理依赖对象的提供方式。
  // 组件或服务需要某个依赖时，可以通过构造函数参数等方式请求 Angular 提供它。
  //
  // provide: MatPaginatorIntl 表示「当有人请求 MatPaginatorIntl 这个依赖时」。
  // useFactory: paginatorIntl 表示「调用 paginatorIntl 函数来创建要提供的对象」。
  // 这里传的是函数本身，没有写 paginatorIntl()，调用时机由 Angular 决定。
  // 这样，应用中没有另行覆盖此配置的 Material 分页器，就会共用这套日文文字。
  //
  // AuthService、AuthGuard、CouponService 已使用 @Injectable({ providedIn: "root" })，
  // 表示由应用根级注入器提供，所以不需要在这里重复登记它们。
  providers: [
    // 全局默认语言和币种。DatePipe 使用日本时间显示订单的时间戳，避免跨地区访问时日期不一致。
    { provide: LOCALE_ID, useValue: "ja-JP" },
    { provide: DEFAULT_CURRENCY_CODE, useValue: "JPY" },
    { provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: "+0900" } },
    { provide: MatPaginatorIntl, useFactory: paginatorIntl },
    // useClass 让 Angular 创建 ApiInterceptor。multi: true 把它加入拦截器数组，
    // 这样可以同时注册多个拦截器。只在文件顶部 import 类不会让 HTTP 请求经过它。
    { provide: HTTP_INTERCEPTORS, useClass: ApiInterceptor, multi: true },
  ],

  // bootstrap：指定启动根模块时要创建的根组件。
  // AppComponent 的 selector 是 "app-root"，与 index.html 中的 <app-root> 对应。
  // 注意 declarations 只是声明组件；bootstrap 才决定首先创建哪个组件作为应用入口。
  // 登录页等其他页面组件由路由创建，弹窗组件则由 MatDialog 按需创建。
  bootstrap: [AppComponent],
})

// 导出根模块类，供 main.ts 中的 bootstrapModule(AppModule) 使用。
// 类体可以为空，因为本模块的配置已经写在上面的 @NgModule 元数据中。
export class AppModule {}

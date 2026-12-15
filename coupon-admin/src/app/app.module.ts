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
import { NgModule } from "@angular/core";

// BrowserModule 提供在浏览器中运行应用所需的基础能力。
// 它还导出了 CommonModule，让模板可以使用 *ngIf、*ngFor、date、number 等指令/管道。
// BrowserModule 放在根模块中；以后拆分普通功能模块时，通常在功能模块中导入 CommonModule。
import { BrowserModule } from "@angular/platform-browser";

// 启用 Angular 动画支持。本项目的 Material 弹窗、菜单等组件会用到相关能力。
import { BrowserAnimationsModule } from "@angular/platform-browser/animations";

// 响应式表单模块：让模板识别 [formGroup]、formControlName 等表单指令。
// 本项目用它将登录表单、筛选表单、优惠券编辑表单与 TypeScript 中的表单模型连接起来。
// 输入值、必填校验、错误状态等，主要由各组件中的 FormGroup/FormControl 管理。
import { ReactiveFormsModule } from "@angular/forms";

// 路由模块：根据 URL 决定显示哪个页面，并提供 routerLink、router-outlet 等指令。
import { RouterModule } from "@angular/router";

// 注册语言/地区数据的函数，供 Angular 的日期、数字、货币等格式化功能使用。
import { registerLocaleData } from "@angular/common";

// Angular 内置的中文地区数据。zh 是本文件接收该默认导出时使用的变量名。
import zh from "@angular/common/locales/zh";

// Material 分页器的国际化配置类，集中管理「每页」「下一页」等文字。
// 稍后会创建它的实例，并通过 providers 提供给应用中的分页器。
import { MatPaginatorIntl } from "@angular/material/paginator";

// 这是项目自己封装的模块，集中导入并导出了 Material 按钮、表格、弹窗、输入框等模块。
// 在下面的 imports 中引入它后，本模块的组件模板就能使用这些 Material 组件。
import { MaterialModule } from "./shared/material.module";

// 根组件：整个应用的最外层组件，本项目的模板内容是 <router-outlet>。
import { AppComponent } from "./app.component";

// 通用 SVG 图标组件，模板中通过 <app-icon name="ticket"> 等方式使用。
import { IconComponent } from "./shared/icon.component";

// 通用说明/确认弹窗，用于使用指南、删除确认等场景。
import { InfoDialogComponent } from "./shared/info-dialog.component";

// 登录页面组件，负责账号密码输入、表单校验和调用模拟登录服务。
import { LoginComponent } from "./pages/login/login.component";

// 优惠券工作台组件：同时承载列表页和概览页，由路由 data 区分显示内容。
import { CouponsComponent } from "./pages/coupons/coupons.component";

// 优惠券表单弹窗组件，用于新建、编辑以及只读查看详情。
import { CouponDialogComponent } from "./pages/coupons/coupon-dialog.component";

// 登录路由守卫：进入受保护的页面前，检查当前浏览器中是否存在有效的登录状态。
import { AuthGuard } from "./core/auth.service";

// 把中文格式化数据注册到 Angular 中，供指定中文 locale 的管道等功能使用。
// 注意：注册数据不会自动把整个应用的默认语言改为中文，也不会翻译界面文案。
// 默认 locale 由 LOCALE_ID 决定；本文件没有覆盖它，因此仍使用默认的 en-US。
// 如需全局使用中文格式，可以另外提供 { provide: LOCALE_ID, useValue: "zh" }，
// 并从 @angular/core 导入 LOCALE_ID。下面的分页中文文字则是单独配置的。
registerLocaleData(zh);

/**
 * 创建一个使用中文文字的分页器配置对象。
 *
 * 这是一个普通函数；在后面的 providers 中，它会被登记为「工厂函数」。
 * 当 Angular 需要提供 MatPaginatorIntl 时，会调用它取得配置对象。
 * 函数后面的「: MatPaginatorIntl」是 TypeScript 返回值类型，说明返回什么对象。
 */
function paginatorIntl(): MatPaginatorIntl {
  // 先创建 Material 默认的分页文字配置，再按项目需要修改其中的属性。
  const intl = new MatPaginatorIntl();

  // 页容量选择框旁的文字，例如「每页 6」。
  // 这里只修改文字；每页多少条、可选哪些条数，配置在 coupons.component.html 中。
  intl.itemsPerPageLabel = "每页";

  // 翻页按钮的提示文字，同时也是屏幕阅读器可以读取的无障碍标签。
  intl.nextPageLabel = "下一页";
  intl.previousPageLabel = "上一页";
  intl.firstPageLabel = "第一页";
  intl.lastPageLabel = "最后一页";

  // 覆盖默认的范围文字生成函数，例如显示「1–6 条，共 12 条」。
  // page：当前页索引，从 0 开始；第一页是 0，第二页是 1。
  // size：每页显示多少条；length：当前查询结果的总条数。
  //
  // length === 0 ? ... : ... 是三元表达式：没有数据时返回前者，否则返回后者。
  // 起始序号 = page * size + 1，因为用户看到的条目序号从 1 开始。
  // 结束序号用 Math.min 限制，避免最后一页不足 size 条时显示超出总数的序号。
  // 例如 page=1、size=6、length=10，结果为「7–10 条，共 10 条」。
  // 反引号中的 ${...} 是模板字符串，可以把计算结果插入文字中。
  // 此函数只负责生成文字；实际列表分页由 CouponsComponent 处理。
  intl.getRangeLabel = (page, size, length) =>
    length === 0
      ? "0 条，共 0 条"
      : `${page * size + 1}–${Math.min((page + 1) * size, length)} 条，共 ${length} 条`;

  // 把配置好的对象交给 Angular，后续分页器就可以使用这些中文标签。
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
    // 各页面复用的图标。
    IconComponent,
    // 通过 MatDialog 打开的通用说明/确认弹窗。
    InfoDialogComponent,
    // 路由 /login 对应的登录页面。
    LoginComponent,
    // 路由 /coupons 和 /overview 共用的工作台页面。
    CouponsComponent,
    // 通过 MatDialog 打开的优惠券新建/编辑/详情弹窗。
    CouponDialogComponent,
  ],

  // imports：导入其他模块，使用它们导出的组件、指令、管道以及提供的相关能力。
  // 例如只有引入 ReactiveFormsModule，模板才能识别 [formGroup]、formControlName。
  // 在这种 NgModule 写法中，仅在文件顶部写 import，并不能完成模板依赖的配置。
  imports: [
    // 浏览器运行环境及常用模板功能。
    BrowserModule,
    // Angular 动画支持。
    BrowserAnimationsModule,
    // 响应式表单功能。
    ReactiveFormsModule,
    // 本项目需要的 Angular Material 组件集合。
    MaterialModule,

    // forRoot() 配置应用的根路由，并提供路由服务；通常只在根级配置一次。
    // 以后拆分功能模块时，可使用 RouterModule.forChild(...) 添加该模块的路由。
    // 路由表按从上到下的顺序匹配，因此兜底的 ** 要放在最后。
    // path 写 URL 的路径部分，不带开头的 /，例如 "login" 对应 /login。
    // 匹配成功后，指定的 component 会显示在 AppComponent 的 <router-outlet> 中。
    RouterModule.forRoot([
      // 登录页无需守卫，未登录的用户也能进入并填写账号密码。
      { path: "login", component: LoginComponent },
      {
        // 优惠券管理页，例如 http://localhost:4200/coupons。
        path: "coupons",
        component: CouponsComponent,

        // canActivate 中的守卫决定是否允许激活这个页面。
        // 本项目 AuthGuard 在已登录时返回 true；否则返回指向 /login 的 UrlTree。
        // UrlTree 是路由地址的结构化表示，Angular 根据它跳转到登录页。
        // 这里检查的是前端模拟登录状态；真实系统还需要后端校验访问权限。
        canActivate: [AuthGuard],
      },
      {
        // 数据概览页复用 CouponsComponent，避免重复实现侧栏、顶栏等工作台结构。
        path: "overview",
        component: CouponsComponent,
        // 概览页同样要求先登录。
        canActivate: [AuthGuard],

        // data 是开发者自定义的静态路由数据，不会作为查询参数拼到 URL 中。
        // CouponsComponent 在 ngOnInit 中读取 route.snapshot.data["overview"]。
        // true 时显示统计概览；/coupons 没有这个标记，因此显示优惠券列表。
        data: { overview: true },
      },

      // 访问网站根路径 / 时，自动转到 /coupons，之后仍会执行该页面的登录守卫。
      // pathMatch: "full" 要求剩余路径完全匹配空路径，避免空路径前缀匹配到其他页面。
      { path: "", redirectTo: "coupons", pathMatch: "full" },

      // ** 是通配符：未被前面规则匹配的路径都转到 /coupons。
      // 例如输入 /unknown，最终进入管理页；若未登录，再由守卫引导到登录页。
      { path: "**", redirectTo: "coupons" },
    ]),
  ],

  // providers：配置 Angular 的依赖注入（DI），即由 Angular 管理依赖对象的提供方式。
  // 组件或服务需要某个依赖时，可以通过构造函数参数等方式请求 Angular 提供它。
  //
  // provide: MatPaginatorIntl 表示「当有人请求 MatPaginatorIntl 这个依赖时」。
  // useFactory: paginatorIntl 表示「调用 paginatorIntl 函数来创建要提供的对象」。
  // 这里传的是函数本身，没有写 paginatorIntl()，调用时机由 Angular 决定。
  // 这样，应用中没有另行覆盖此配置的 Material 分页器，就会共用这套中文文字。
  //
  // AuthService、AuthGuard、CouponService 已使用 @Injectable({ providedIn: "root" })，
  // 表示由应用根级注入器提供，所以不需要在这里重复登记它们。
  providers: [{ provide: MatPaginatorIntl, useFactory: paginatorIntl }],

  // bootstrap：指定启动根模块时要创建的根组件。
  // AppComponent 的 selector 是 "app-root"，与 index.html 中的 <app-root> 对应。
  // 注意 declarations 只是声明组件；bootstrap 才决定首先创建哪个组件作为应用入口。
  // 登录页等其他页面组件由路由创建，弹窗组件则由 MatDialog 按需创建。
  bootstrap: [AppComponent],
})

// 导出根模块类，供 main.ts 中的 bootstrapModule(AppModule) 使用。
// 类体可以为空，因为本模块的配置已经写在上面的 @NgModule 元数据中。
export class AppModule {}

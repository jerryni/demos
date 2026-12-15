# 券刻 · 优惠券管理系统

Angular 15 + Angular Material 15 的纯前端后台，包含模拟登录、优惠券增删改查及数据概览。无需后端、数据库或环境变量。

## 启动

```sh
cd coupon-admin
npm install
npm start
```

打开 http://localhost:4200 。演示账号：`admin`，密码：`admin123`。

Angular 15 官方兼容 Node.js 18；项目提供 `.nvmrc`，可使用 `nvm install && nvm use` 切换。当前工作区 Node.js 22.21.1 上也已完成生产构建验证。

```sh
npm run build
```

构建产物：`dist/coupon-admin`。部署到静态服务器时，将未知路径回退到 `index.html`，以支持 `/login`、`/coupons`、`/overview` 的直接访问。

## 功能

- 模拟异步登录、密码显示切换、7 天记住登录、退出登录与路由守卫。
- 满减券、折扣券、包邮券的创建、编辑、详情和删除。
- 名称/优惠码搜索、类型筛选、状态标签、分页、当前页多选及批量删除。
- 优惠券启用/停用；按本地日期自动判断未开始、进行中、已过期。
- 表单验证：名称必填、优惠码格式及唯一性、金额和门槛、整数发行量、日期顺序。
- 已领取的优惠券，发行总量不能调低至已领取数以下。
- 导出当前筛选结果为 UTF-8 BOM CSV，兼容中文；文本单元格防止公式注入。
- 数据概览根据当前优惠券计算数量、领取量、核销量、核销率和类型分布。
- 加载骨架、空结果、存储错误提示、确认弹窗和操作反馈。
- 桌面与移动端布局，窄屏侧栏切换、表格横向滚动。

## 模拟数据说明

首次使用时初始化 12 张示例优惠券，有效期相对首次打开日期生成。示例领取量、核销量是模拟数据，不包含真实发券/核销接口。

优惠券存储于 `localStorage['coupon-admin.coupons.v1']`，刷新后保留；数据只属于当前浏览器/站点地址。若要恢复初始示例，只删除这一项并刷新；不会读取或修改其他应用的数据。

登录状态使用 `coupon-admin.session.v1`：勾选「7 天内记住我」时写入 localStorage；取消勾选时写入 sessionStorage，并在关闭页面会话或 1 天后失效。账号密码校验和路由守卫均在前端，仅用于演示，不具备真实身份认证的安全性。

请求使用 RxJS timer 模拟 350ms 数据请求和 650ms 登录请求。持久化失败会显示错误，不伪装成保存成功。页面图标随源码打包，无需外部 CDN。

## 目录

```text
src/app/
  core/                  # 登录、路由守卫、优惠券模型、模拟服务和初始数据
  pages/login/           # 登录页面
  pages/coupons/         # 列表/概览页面及优惠券编辑、详情弹窗
  shared/                # Material 模块、SVG 图标、通用确认/帮助弹窗
  app.module.ts          # 模块、路由与中文分页
src/styles.scss          # Material 主题及全局样式
```

版本兼容参考：[Angular 官方版本表](https://angular.dev/reference/versions)。组件参考：[Angular Material 15](https://v15.material.angular.dev/components)。

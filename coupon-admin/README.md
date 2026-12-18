# コアラ · 优惠券管理系统（日语版）

这个练习项目使用 Angular 15 和 Angular Material 15 展示页面，用 Express 在本机模拟电商后台接口。浏览器发送真实 HTTP 请求，Express 把优惠券写入本地 JSON 文件。无需安装数据库。

## 日文界面与数据约定

后台只提供日语界面，不包含语言切换。代码注释与学习文档使用中文，下面用日文标出可以直接点击的按钮。用户填写的名称和说明会按原文保存。

- 在 [AppModule](src/app/app.module.ts) 注册 `ja-JP`、`JPY` 和日本时区，设置 Material 分页文案。页面、CSV、提示、演示账号和示例数据直接使用日文。
- 金额均为整数日元。定额券的 `value: 500` 表示减免 500 円，定率券的 `value: 15` 表示 15% OFF（相当于中文的 8.5 折），按订单金额计算后舍去不足 1 日元的优惠。免运费券按模拟运费 500 円抵扣。
- 活动、领券和报表以日本时间（JST）零点为日界。接口日期使用 `YYYY-MM-DD`，事件时间戳使用 ISO 8601，页面显示为 `YYYY/MM/DD`。浏览器原生日期控件的格式取决于浏览器和操作系统设置。
- 日本版的运行数据保存在 `mock/data/ja-JP/`，与旧版数据独立。示例金额为日元样例，没有把旧订单按汇率换算。优惠券搜索支持全角英文、数字和半角片假名，例如 `ＷＥＬＣＯＭＥ２０`。

## 启动项目

从仓库根目录进入项目。已安装依赖时，只需在 `coupon-admin` 目录里运行 `npm start`。

```sh
cd coupon-admin
npm ci
npm start
```

打开 [本地工作台](http://127.0.0.1:4200)，使用演示账号 `admin` 和密码 `admin123`。项目在 `.nvmrc` 中指定了 Node.js 18.20.8。使用 nvm 时可以在安装依赖前运行 `nvm install` 和 `nvm use`。

| 命令                | 用途                                                     |
| ------------------- | -------------------------------------------------------- |
| `npm start`         | 用 concurrently 同时运行下方两个服务，按 Ctrl+C 一起停止 |
| `npm run serve`     | 单独启动 Angular CLI，监听 4200 端口                     |
| `npm run mock`      | 单独运行 `node mock/server.js`，监听 3000 端口           |
| `npm run test:mock` | 在临时目录和随机端口执行接口测试，不改动演示数据         |
| `npm run build`     | 构建 Angular 页面到 `dist/coupon-admin`                  |

两个服务都只监听本机。修改 Angular 源码后，CLI 会自动重新编译。修改 Mock 代码、演示账号或代理配置后，请重启相应的服务。

## 创建一次营销活动

以「春のコスメフェア」为例，先从左侧菜单进入[营销活动管理](http://127.0.0.1:4200/campaigns)。在列表中可以按名称或 ID 搜索，按状态、人群和渠道筛选。顶部四项统计覆盖所有活动。

1. 点击「新規作成」，填写名称、日期、预算和说明。选择「会員」和「クーポンセンター」，暂时不选券，点击「下書き保存」。
2. 在活动详情点击「クーポン作成」。弹窗会选中「春のコスメフェア」，填写券名和唯一优惠码，确认有效期与活动有交集后保存。也可以通过「紐付けを変更」选择已有模板。
3. 在详情点击「公開」。开始日期晚于今天时显示「開始前」，到开始日后为「実施中」，结束日当天仍有效。下线可暂停新发券。若要复制活动，通过「その他の操作」进入，副本沿用预算、人群、渠道和说明，重设日期，留空关联券，统计从零开始。
4. 在「クーポンセンター」添加这张券，设置展示时间和人群，上架并发布。切到「公開中」，选择会员 U10002 领取。换成新用户 U10001 就看不到这张会员券。实际领取时，活动、模板、投放位三处的规则都要满足。
5. 在「発行履歴」模拟下单并支付。回到活动详情查看累计领取、核销率、用券 GMV 和预算进度。点击「キャンペーン分析」会带上活动 ID 和起始日期，按领取日期查看明细，单次最多 366 天。

### 改配置时注意什么

- **券的归属**。一张模板同时最多归属一个活动，转入其他活动或解除关联会在确认保存后立即生效，包括保存活动草稿。未关联或关联草稿的券暂停发放。用户已领券保留领取时的 `campaignId`，核销计入原活动。
- **预算和渠道**。已用预算按已支付订单的实际减免金额累计。达到预算后暂停领券中心、客服发券和补发。已有的券仍可在有效期内核销，最终金额可能超过预算。客服发券与补发共用「サポート発行」渠道，也受活动人群限制。
- **删除限制**。进行中或未开始的活动需要先下线，已关联模板需要先解除关联。有领取历史的活动会保留，便于复查订单。

## 从发券到核销，自己走一遍

1. 在「クーポン管理」点击券名进入独立详情页。切换 7 天或 30 天趋势，查看基本信息、使用规则、领取记录、核销记录和操作日志。编辑可变更模板的归属活动，复制创建则需填写新的优惠码。
2. 在「クーポンセンター」添加进行中的券，设置展示分类、日期、人群和限领次数。拖动手柄或点击上下箭头排序，右侧手机随表单预览。头图支持 512 KB 以内的 PNG、JPEG 和 WebP。选择「下書き保存」只保存后台配置，点击「公開する」并确认后才更新已发布版本。
3. 切换到「公開中」，在手机预览中选择新用户 U10001、会员 U10002 或普通用户 U10003，点击领取。只有上架、处于展示期、模板进行中且活动允许发放的券才会对指定人群展示。限领按同一用户在领券中心领取这张模板的历史记录计算，客服发券单独计数。
4. 在「発行履歴」输入上一步的用户 ID，点击查询。打开待使用券的详情，模拟下单后券被锁定。再打开「詳細・注文」，可以取消订单或模拟支付。支付后该券变成已使用，可在模板的核销记录中找到订单。这些操作只写入本地数据。
5. 客服可以手动发券给 U10001 至 U16000，也能按用户 ID 或模拟手机号（如 090-0000-0001）搜索。对待使用券可以作废，对已作废或已过期的券可以补发一次。需要填写原因并确认。补发会生成新的用户券并消耗库存，原券仍保留记录。
6. 在「キャンペーン分析」选择活动和领取日期，检查用券成交、渠道分布、排行与转化漏斗，点击名称可回到详情。自定义区间上限为 366 天。CSV 的数据范围跟随已提交的筛选条件。

## 建议的 Angular 阅读顺序

- [根路由](src/app/app-routing.module.ts) 使用 `forRoot`，在登录和 [管理后台布局](src/app/layout/layout.component.html) 之间切换。布局里还有一个 `router-outlet`，因此在业务页面之间切换时可以保留左侧菜单和顶部账号。
- [活动模块](src/app/pages/campaigns/campaigns.module.ts) 把 `/campaigns`、`/campaigns/new`、`/campaigns/:id/edit` 和 `/campaigns/:id` 分别交给列表、配置和详情组件。[配置组件](src/app/pages/campaigns/campaign-editor.component.ts) 复用同一张响应式表单，`forkJoin` 等活动和优惠券两个请求都返回，再回填已有数据。
- 跟着「保存して公開」按钮，依次阅读 [save()](src/app/pages/campaigns/campaign-editor.component.ts)、[OperationsService.saveCampaign()](src/app/core/operations.service.ts)、[Express 活动路由](mock/routes/campaign.js) 和[活动业务规则](mock/utils/campaign.js)。表单用 `couponIds` 表示选中的模板，服务端把归属写到模板的 `campaignId`，下次读取时再按这个字段还原列表。活动的 `state` 表示管理员的操作，`status` 还考虑当前日期。
- [优惠券模块](src/app/pages/coupons/coupons.module.ts) 使用 `forChild` 添加路由。[详情页](src/app/pages/coupons/coupon-detail.component.ts) 从 `paramMap` 取出路径中的 `:id`。业务模块通过 `loadChildren` 按需加载，[公共模块](src/app/shared/shared.module.ts) 负责导出共享的模板依赖。
- [用户券表格](src/app/shared/ledger/ledger.component.ts) 既可以独立查询所有用户券，也可以接收详情组件传入的优惠券 ID。当发券、补发、作废或支付成功时，`@Output` 事件通知详情页重新获取统计数据。
- [领券中心表单](src/app/pages/center/center.component.ts) 用 `FormArray` 管理可排序的投放位。[手机预览](src/app/pages/center/phone.component.ts) 用 `@Input` 接收配置，用 `@Output` 向父组件提出领取请求。修改未保存时请先保存草稿再离开。多窗口同时编辑时，服务端通过版本号拒绝旧配置覆盖最新配置。
- [活动分析](src/app/pages/analytics/analytics.component.ts) 将 HTTP 返回的数据转换成 ECharts 配置。[图表组件](src/app/shared/chart.component.ts) 负责加载图表库、响应容器宽度变化和释放实例。可以在 Network 面板观察首次打开详情或分析页才下载的图表脚本。

## 统计口径

- 模板 ID（CP 开头）定义可发放的券。用户券 ID（UC 开头）标识一次发放。下单后，订单快照（OD 开头）和操作日志保存在对应用户券内，避免分别写入多个文件。发放时记录到期日和所属活动，修改模板不改变此前的到期日及活动归属。停用阻止新发放，已领券在有效期内仍可使用。
- 详情的趋势按事件发生日统计。活动分析按领取日期选出一批券，再查看其中截至当前已核销的数量。作废不会抹去发放记录。核销率等于已核销张数除以领取张数，领取人数按用户 ID 去重。
- 演示中每单使用一张券，用券 GMV 按已支付订单的实付金额汇总，优惠金额按减免金额汇总。没有接入真实支付、退款和 App 埋点。漏斗中的曝光和访问为模拟估算，后面三步根据领取、关联订单和支付记录去重。
- 删除模板会让关联的用户券退出当前用户券列表，活动预算和活动分析仍保留历史记录，已删除的模板不再提供详情链接。若只想关闭一个投放渠道，请将其在领券中心下架并发布。若要停止后续发放且保留原有报表，请使用「クーポンを停止」。

## 跟着一次查询读代码

登录后按 F12 打开浏览器开发者工具，切到 **Network → Fetch/XHR**，在列表里搜索 `WELCOME20` 并点「検索」。选中 `coupons?…` 这条请求，依次查看请求参数、请求头和响应。可以对照终端中带 `[mock]` 的日志阅读以下代码。

1. [列表模板](src/app/pages/coupons/coupons.component.html) 的表单提交事件调用 [CouponsComponent](src/app/pages/coupons/coupons.component.ts) 的 `search()`。组件保存筛选条件并回到第一页，`reload$` 通知订阅者加载数据。
2. [CouponService.list()](src/app/core/coupon.service.ts) 用 `HttpClient.get()` 描述请求。组件订阅后，浏览器才会发出请求。Material 从第 0 页开始计数，组件把它转成接口约定的第 1 页。
3. [ApiInterceptor](src/app/core/http.interceptor.ts) 复制请求，加上 `Authorization: Bearer <token>` 请求头。[AppModule](src/app/app.module.ts) 的 `imports` 引入 `HttpClientModule`，`providers` 把拦截器加入处理请求的队列。
4. 浏览器请求当前站点的 `/api/coupons`，所以 Network 显示的是 **4200**。[angular.json](angular.json) 中的 `serve.options.proxyConfig` 指向 [proxy.conf.json](proxy.conf.json)。Angular CLI 将以 `/api` 开头的请求转交给 **3000**，保留路径和查询参数。`changeOrigin` 让转发时的 Host 请求头指向目标服务。
5. [Express 入口](mock/server.js) 按顺序执行[模拟延迟](mock/middleware/delay.js)和[登录校验](mock/middleware/auth.js)。[优惠券路由](mock/routes/coupon.js) 读取文件，调用[业务函数](mock/utils/coupon.js)筛选数据，再截取当前页。
6. [CouponService](src/app/core/coupon.service.ts) 用 `map` 取出响应中的 `data`。组件把 `data.list` 交给表格，把 `data.total` 交给分页器。快速切换状态时，`switchMap` 取消上一次订阅，避免较慢的旧结果覆盖最新的查询。

还可以点「リセット」再翻到第二页。初始 12 张券每页显示 6 张，观察 `page=2`、`pageSize=6` 和 `total=12`。同一时间发出的 `/statistics` 查询全库统计，因此筛选出 1 张券时，顶部总数仍是 12。导出会包含全部匹配结果，由浏览器生成日文 CSV。

## 登录过程

- [登录组件](src/app/pages/login/login.component.ts) 调用 [AuthService.login()](src/app/core/auth.service.ts)，将用户名、密码和是否记住登录提交给 [Express 登录路由](mock/routes/auth.js)。登录模拟等待 650 毫秒，优惠券接口等待 350 毫秒。
- 账号匹配后，服务器生成随机凭证 Token 并返回过期时间。[SessionService](src/app/core/session.service.ts) 只保存这两项，键名为 `coupon-admin.session.v2`。勾选「7日間ログイン状態を保持」使用 `localStorage`，有效期 7 天。未勾选使用 `sessionStorage`，只在当前标签页会话中保存，最长 1 天。
- `AuthGuard` 在进入列表和概览前检查本地凭证及有效期。Express 对每次受保护的请求再次检查凭证。登录时收到 401 会提示密码错误，其他接口收到当前会话的 401 会清除登录状态并返回登录页。
- 正常退出时，Express 撤销本次会话，其他浏览器仍可使用自己的凭证。服务不可用时，前端仍会清除本地凭证，服务端会话可能保留到过期。

## 接口速查

除登录外，以下请求均需携带 Token。成功响应的格式为 `{ "code": 200, "message": "操作が完了しました。", "data": ... }`。失败时 `data` 为 `null`，`message` 是日文错误提示，`code` 与 HTTP 状态码一致。例如参数有误返回 400，未登录返回 401，优惠券不存在返回 404，优惠码重复返回 409。

| 方法   | 路径                        | 用途                                                                                                |
| ------ | --------------------------- | --------------------------------------------------------------------------------------------------- |
| POST   | `/api/auth/login`           | 提交 `username`、`password`、`remember`，返回 `token` 和 `expiresAt`                                |
| GET    | `/api/auth/profile`         | 获取当前用户资料                                                                                    |
| POST   | `/api/auth/logout`          | 撤销当前登录凭证                                                                                    |
| GET    | `/api/coupons`              | 根据 `keyword`、`type`、`status`、`page`、`pageSize` 查询，返回 `list`、`total`、`page`、`pageSize` |
| GET    | `/api/coupons/statistics`   | 返回总数、领取量、核销量、各类型和状态的数量                                                        |
| GET    | `/api/coupons/export`       | 按当前筛选条件返回全部匹配记录，不分页                                                              |
| GET    | `/api/coupons/:id`          | 查看详情或打开编辑弹窗前获取最新记录                                                                |
| POST   | `/api/coupons`              | 新增一张券                                                                                          |
| PUT    | `/api/coupons/:id`          | 保存整张编辑表单                                                                                    |
| PATCH  | `/api/coupons/:id/status`   | 用 `{ "enabled": false }` 停用，传 `true` 启用                                                      |
| DELETE | `/api/coupons/:id`          | 删除一张券                                                                                          |
| POST   | `/api/coupons/batch-delete` | 提交 `{ "ids": ["CP1001", "CP1002"] }`，全部存在才会删除                                            |

路径里的 `:id` 要替换成实际 ID，例如 `/api/coupons/CP1001`。表单字段见 [CouponInput](src/app/core/coupon.model.ts)。[编辑弹窗](src/app/pages/coupons/coupon-dialog.component.ts) 只提交允许修改的字段，服务器维护 ID、创建时间、领取量和核销量。服务器根据启用开关和本地日历日期计算状态，开始日、结束日均包含在有效期内。

### 新增接口

[前端服务](src/app/core/operations.service.ts) 将请求发送到 [Express 路由](mock/routes/reports.js)。下表省略公共前缀 `/api`，所有接口都需要登录。

| 方法   | 路径                                               | 用途                                                                        |
| ------ | -------------------------------------------------- | --------------------------------------------------------------------------- |
| GET    | `/campaigns`                                       | 返回活动、当前关联的模板 ID、状态和累计指标，列表在浏览器内筛选分页         |
| GET    | `/campaigns/:id`                                   | 查看活动详情和关联的优惠券模板                                              |
| POST   | `/campaigns`                                       | 新建或复制活动，提交配置、`couponIds` 和已知的归属 `owners`                 |
| PUT    | `/campaigns/:id`                                   | 提交活动配置和 `version`，版本过期或归属冲突时返回 409                      |
| PATCH  | `/campaigns/:id/status`                            | 提交 `state`（`online` 或 `offline`）和 `version`                           |
| DELETE | `/campaigns/:id?version=1`                         | 使用当前版本号删除没有关联券和领取历史的非投放活动                          |
| GET    | `/reports/coupons/:id?days=7`                      | 获取模板详情、投放规则、趋势和日志                                          |
| GET    | `/user-coupons`                                    | 按用户、券、状态、渠道、领取日期查询明细。传 `export=true` 返回所有匹配记录 |
| POST   | `/user-coupons`                                    | 提交 `userId`、`couponId`、`reason` 手动发券                                |
| POST   | `/user-coupons/:id/:action`                        | 作废 `void`、补发 `reissue`、模拟下单 `lock`、取消 `cancel`、支付 `pay`     |
| GET    | `/coupon-center`                                   | 获取草稿、已发布内容、版本和模拟用户的领取次数                              |
| PUT    | `/coupon-center/draft` 或 `/coupon-center/publish` | 保存草稿或发布，提交 `config` 和 `version`                                  |
| POST   | `/coupon-center/claim`                             | 在已发布版本中模拟指定用户领券                                              |
| GET    | `/analytics`                                       | 按 `start`、`end` 与可选的 `campaignId` 汇总报表                            |

## 数据存在哪里

- [mock/data/users.json](mock/data/users.json) 提供公开的演示账号。请勿填入真实密码。
- `mock/data/ja-JP/coupons.json` 首次启动时由 [mock/seed.js](mock/seed.js) 生成 12 张券。连接同一 Mock 服务的浏览器共享数据，重新查询或刷新即可看到其他窗口的修改。旧版浏览器中的优惠券保留原样，不会自动迁移。
- `mock/data/ja-JP/sessions.json` 只保存用户 ID、Token 摘要和到期时间。所有运行时文件均已加入 `.gitignore`，重启服务时保留数据。
- `mock/data/ja-JP/user-coupons.json` 由[模拟记录生成函数](mock/utils/ledger.js)首次启动时根据已有模板的领取量和核销量创建。此后每次查询按领取明细重新统计，模板文件内的旧数值只作为初始参考。用户目录按固定规则生成，界面仅显示脱敏号码。
- `mock/data/ja-JP/coupon-center.json` 保存草稿和已发布配置。
- `mock/data/ja-JP/campaign-config.json` 保存活动配置。首次启动时使用 [campaigns.json](mock/data/campaigns.json) 的四个活动 ID 和名称，结合已有模板日期生成示例排期和预算。以后启动会使用已保存的配置。
- 如需恢复初始示例，先停止服务，将 `mock/data/ja-JP/` 里的 `coupons.json`、`user-coupons.json`、`campaign-config.json` 和 `coupon-center.json` 一起移到项目外备份，再启动服务。仅清空浏览器缓存不会重置优惠券。保留内容为 `[]` 的文件会保留空列表。

[文件读写](mock/utils/database.js) 面向本机单进程、小数据量练习。领取和核销数量为演示数据，没有连接真实 App。`npm run build` 只生成前端资源，开发代理不会打进构建产物。部署时需要单独为 `/api` 配置后端，并让其他前端路由回退到 `index.html`。请勿将演示账号和 Mock 服务用于生产环境。

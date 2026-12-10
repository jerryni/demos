# 小事 · 个人待办

一个简单的中文个人待办应用：创建、修改、完成、删除、筛选、分页、JSON 导出，以及登录后的跨设备同步。前端为 HTML/CSS/JavaScript，后端为 Python 3.12，数据存储在 DynamoDB。

已部署：[打开小事](https://d2r2c9ytjcx6x0.cloudfront.net)。用户名 `owner`；初始密码在本机 `.local/owner-credentials.json`，首次登录需改密码。

## 架构

```mermaid
flowchart LR
  Browser[浏览器] --> CF[CloudFront 静态页面缓存]
  CF -->|OAC 签名| App[Lambda 应用]
  Browser --> Cognito[Cognito 私人账号登录]
  Browser -->|临时 IAM 签名 + 访问令牌| URL[Lambda Function URL]
  URL --> App
  App --> DB[(DynamoDB)]
  Hour[每小时检查 / 流量告警] --> Guard[费用保护 Lambda]
  Guard -->|必要时并发数设为 0| App
```

- 区域：`ap-southeast-2`，CLI profile：`aws-toolkit`，CloudFormation stack：`aws-todo`。
- 仅管理员可创建用户；无公开注册、短信或收费邮件服务。初始用户名为 `owner`，首次登录必须改密码。
- API 要求短期 Cognito 身份凭证的 SigV4 签名，后端还调用 Cognito 验证访问令牌及撤销状态。用户只能访问自己的 DynamoDB 分区。
- 静态资源随 Lambda 一起打包，由 CloudFront 缓存。API 直接访问经过 IAM 认证的 Function URL。没有额外的 S3 打包桶、API Gateway、NAT、RDS 或自定义域名。
- 使用条件写入防止多个页面互相覆盖；界面以纯文本渲染用户输入；不在日志记录任务正文或凭证。

## 费用边界

目标是在个人低用量及共享免费额度充足时维持 0 元，不承诺无限期、任意流量下免费。AWS 免费额度按项目/账号汇总，其他应用也会消耗额度。

2026-12-10 部署前检查结果：项目为 **Free Plan**、剩余免费抵扣金 **100 USD**，计划到期时间为 **2027-06-10 07:05 UTC**。这些数值会变化，应以 AWS 实时状态为准。免费计划到期与某些服务持续提供免费用量是两件事；本项目不会自动升级付费计划。需要在到期前导出数据并决定是否继续，不能依赖本应用的 Retain 设置阻止 AWS 在账号层面停用或清理资源。

| 服务 | 本项目设置 | 参考免费额度 |
| --- | --- | --- |
| Lambda | 128 MB，应用超时 10 秒，无预置并发 | 每月 100 万次请求、400,000 GB-秒 |
| DynamoDB | 预置 2 RCU / 2 WCU，自动扩容关闭 | 合计 25 RCU / 25 WCU、25 GB 存储 |
| CloudFront | 标准按量计费模式，只缓存静态页面 | 每月 1 TB 出站、1,000 万次 HTTP(S) 请求 |
| Cognito | Lite，私人用户池，无短信 | 直接登录每月 10,000 MAU |
| CloudWatch | 1 个标准告警、日志保留 7 天 | 共享免费告警和日志额度 |

参考：[Lambda 定价](https://aws.amazon.com/lambda/pricing/)、[DynamoDB 定价](https://aws.amazon.com/dynamodb/pricing/provisioned/)、[CloudFront 按量定价](https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/)、[Cognito 定价](https://aws.amazon.com/cognito/pricing/)、[AWS Free Tier](https://aws.amazon.com/free/)。免费计划不使用需要升级的 CloudFront 固定费率订阅。

费用保护规则：

- 每位用户每天最多 500 次 API 操作，UTC 零点换日。读取和导出也计入。
- 应用 5 分钟调用达到 200 次，由 CloudWatch 告警调用保护函数。
- 每小时检查：最近 32 天调用达到 50,000 次、相关服务共享免费额度达到 80%、抵扣金剩余不超过 10 USD、计划距到期不足 7 天、计划变更，均暂停应用。
- 检查失败时按保守策略暂停；不会自动恢复、删除数据库或修改计费计划。
- 暂停把应用 Lambda 并发设为 0。已缓存页面可能仍可打开，API 不可用。数据库、保护函数、告警和 CDN 仍保留，因此**暂停不是整个 AWS 项目的硬性支出上限**。指标和账单有延迟，异常流量也可能在暂停前产生用量。

## 本地运行

要求 Node.js 22、`uv`、AWS CLI v2。Python 3.12 由 uv 管理。

```sh
npm ci
uv sync --locked
npm run build
npm run dev
```

访问 `http://127.0.0.1:4173`。本地开发使用隔离的 Moto 内存数据库，不读取云端任务、不请求 AWS，重启后重置。正式环境不会启用本地认证旁路。

## 验证与部署

```sh
uv run pytest -q
uv run ruff check backend infra scripts tests
uv run python scripts/build.py
uv run python scripts/validate.py
npx playwright install chromium
npm run test:e2e
aws login --profile aws-toolkit
uv run python scripts/deploy.py
uv run python scripts/smoke.py
```

构建产物 `dist/template.json` 包含压缩的 Lambda 与静态资源，保持在 CloudFormation 51,200 字节直接提交上限内；超出时会停止，不会擅自增加存储服务。模板通过 cfn-lint、安全 Guard 规则以及真实项目的 CloudFormation 变更集预部署检查后部署。首次部署分两步创建域名并收紧 CORS 到该域名。

部署结果保存到 `.local/deployment.json`；初始密码只写入 `.local/owner-credentials.json`，文件权限 `600`，目录权限 `700`。这些文件被 Git 忽略。初始密码 7 天有效。请在首次登录改密码后删除这份初始密码文件，或安全保管。云端 smoke 测试创建两个临时用户，验证真实登录、数据隔离和 CRUD 后清理测试用户及测试数据，不使用 owner 账号。

浏览器令牌保存在当前标签页的 sessionStorage，刷新令牌有效期 1 天，访问令牌有效期 15 分钟，可通过 Lite 支持的标准刷新流程续期。Lite 不支持刷新令牌轮换，本项目不会为此升级套餐。退出时撤销刷新令牌；关闭标签页也会清除本地会话。长期 AWS 密钥不会进入前端。

## 管理与数据保留

### 查看调用了哪个接口

在 CloudWatch 日志组 `/aws/lambda/aws-todo-app` 中搜索 `"http_request"`。每次进入应用处理函数的调用会新增一条 JSON 访问日志，记录 `method`、`path`、`statusCode`、`durationMs` 和 `requestId`。例如 `PATCH /api/tasks/{id}` 对应修改或完成任务；`GET /api/tasks` 对应读取列表。任务 ID 统一替换为 `{id}`，未知路径记录为 `<unmatched>`，不记录请求体、查询参数、登录凭证、用户身份或待办内容。

API 响应的 `X-Request-Id` 与日志中的 `requestId`、Lambda `REPORT` 的 RequestId 相同，可在浏览器 Network → 对应 API → Response Headers 查看并搜索。静态缓存响应不附带该头，避免缓存过期的调用编号。

CloudWatch Logs Insights 查询（选择该日志组并缩短时间范围）：

```sql
fields @timestamp, method, path, statusCode, durationMs, requestId
| filter event = "http_request"
| sort @timestamp desc
| limit 50
```

旧的 `REPORT` 没有记录路径，不能事后还原。浏览器直接发给 Cognito 的登录/刷新请求、被 IAM 在函数运行前拒绝的请求、CloudFront 缓存命中，以及函数在完成前被终止的调用，不一定有这条应用访问日志。日志仍保留 7 天，没有增加收费追踪服务。

### 维护命令

```sh
uv run python scripts/manage.py status
uv run python scripts/manage.py pause
uv run python scripts/manage.py resume
uv run python scripts/manage.py export
uv run python scripts/manage.py reset-password
```

恢复前会重新验证费用状态并检查流量告警。恢复需要主动执行，不会定时自动恢复。项目当前 Lambda 总并发配额为 10，不满足预留正数并发的条件，因此恢复使用项目默认并发；暂停使用专属函数并发 `0`。

网页导出需要应用正常运行；命令行导出直接读取数据库，在应用暂停时仍可使用。所有导出写入本机 `.local/`，不上传其他服务。数据库未开启收费备份或 PITR，应定期自行导出重要数据。

如要撤下应用，先导出，再通过 CloudFormation 删除 `aws-todo` stack。DynamoDB 表设置 `DeletionPolicy: Retain` 和 `UpdateReplacePolicy: Retain`，不会跟随 stack 删除；继续保留的表仍受 AWS 额度及账号生命周期限制。用户池会随 stack 删除，重建身份后不会自动关联旧用户分区。只有确认导出可用且不再需要原始数据后，再人工删除保留表。不要通过清空数据库来实现暂停。

## 文件

- `web/`：简洁响应式页面和 Cognito 登录。
- `backend/app.py`：认证、配额、CRUD、静态资源。
- `backend/guard.py`：保守的费用暂停机制。
- `infra/`：可复现 CloudFormation 生成器和安全规则。
- `scripts/`：构建、验证、部署、本地运行、维护。
- `tests/`：数据隔离、条件写入、费用保护及浏览器流程验证。

## 首次交付验证（2026-12-10）

- 25 项后端测试、5 项浏览器测试通过；覆盖 320 / 768 / 1024 / 1440 像素宽度，并人工查看桌面与手机截图。
- CloudFormation lint、安全规则及真实项目预部署验证通过，最终 stack 状态 `UPDATE_COMPLETE`。
- 真实云端验证通过：HTTPS、拒绝未签名请求、首次改密、CRUD、刷新持久化、JSON 导出、跨用户读写隔离、Lite 刷新令牌、退出后的令牌撤销。
- 实际触发 CloudWatch 告警，验证应用自动暂停且签名请求返回 429；随后通过安全检查恢复。最终保护状态为未暂停。
- 临时测试账号与任务已清理；仅保留 `owner`，清单为空，仍要求首次登录改密。
- 验收时计划仍为 FREE，抵扣余额为 140 USD（初始检查后 AWS 额度发生变化），到期日仍为 2027-06-10。未执行计费计划升级。

## 接口日志增强验证（2026-12-10）

- 新增成功、失败、静态请求和日志脱敏测试后，31 项后端测试、5 项浏览器测试及模板验证通过。
- 部署后通过真实浏览器勾选临时任务，验证 `PATCH /api/tasks/{id}` 返回 200，并用响应头的 `X-Request-Id` 在 CloudWatch 找到匹配访问日志。该次处理耗时 146.49 ms。
- 云端完整功能验证通过；临时测试账号与数据已清理，保留 owner 账号及已有任务。

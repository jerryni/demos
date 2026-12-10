# AWS Todo

- 用户希望用中文沟通，讲解程度为 MEDIUM：汇报关键进展，必要时澄清。
- 目标是个人待办应用，尽量在持续免费额度内运行，允许为控制费用暂停。
- AWS CLI profile 为 `aws-toolkit`；所有区域资源必须在 `ap-southeast-2`。
- 使用 CloudFormation 管理资源；保留 DynamoDB 用户数据，禁止自动升级 AWS 套餐。
- 前端只持有短期、最小权限的 Cognito 身份凭证；不得写入长期 AWS 密钥。
- `.local/` 中的部署结果、初始密码和导出文件不得提交或输出到日志。
- 修改后运行后端测试、前端端到端测试和模板验证。

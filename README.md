# JobX

[企业 AI 面试题包 · $499](https://jobx.us/kit) · [面试指南](https://jobx.us/interview-guides) · [运营手册](docs/kit-runbook.md)

[找 AI 工作](https://jobx.us/) · [转型助手](https://jobx.us/agent) · [职业路径](https://jobx.us/paths) · [七天作品](https://jobx.us/projects) · [企业发岗](https://jobx.us/post) · [企业与机构试点](https://jobx.us/hire) · [服务健康状态](https://jobx.us/api/health)

面向全球的 AI 求职网站。界面为英文，转型助手可用中文和英文交流。Cloudflare Worker 同时运行网站、检索、发岗、审核隔离和岗位同步，D1 持久化岗位及运营数据。备用入口为 [Workers 域名](https://jobx-us.boardx.workers.dev/)。

## 使用

- 搜索岗位、技能或公司，在地点输入城市或 Remote。收藏保存在当前浏览器，可用岗位详情链接分享。申请在雇主网站完成。
- 打开 AI career agent，输入“我是老师，想转型 AI 运营，如何准备作品集？”。继续补充地区、远程偏好或目标方向。也可打开某个岗位，点击 Check my fit，按该岗位核对技能并创建七天练习计划。
- Career paths 收录 8 个职业方向，每个都提供就业研究出处、项目、分步骤练习和该类别的在招岗位样本。样本仅代表本站选取的来源，部分岗位缺乏薪酬、技能和办公方式字段。
- 在 Projects 选择方向，记录七天进度、失败案例和自评结果。可导出 Markdown，内容只在当前浏览器内保存。不要录入客户资料。在 [技术交付](https://jobx.us/?collection=delivery) 和 [产品经理](https://jobx.us/?collection=product) 合集中核实湾区和纽约的实际岗位要求。
- 企业在 Post a job 免费投稿，填写职位、工作邮箱和官方申请链接。通过人工核验后公开 30 天。推广选项仅记录意向。企业面试题包独立使用 Stripe 一次性结账，不自动投递或录用。
- Hire 接受雇主和培训机构登记试点意向。页面列出拟试价格，审核服务、授权交接和合同仍待试点验证。

## 运营与资源

- [审核、举报与指标手册](docs/operations.md)
- [订单统计说明](docs/kit-metrics.md) 和 [云端巡检](docs/kit-watch.md)
- [雇主标识来源](docs/marks.md) 和 [首页插画提示词](docs/art.md)

每次上线后核对首页、健康接口、在招岗位链接、模型调用与下一个同步周期。服务使用 UTC 02:30、08:30、14:30、20:30 的 [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)。岗位同步由云端定时触发。

## 本地开发

使用 Node.js 22.19 或更高版本。命令在仓库根目录执行。全新环境可以先按[隔离复验](docs/kit-e2e.md)运行 `node scripts/verify-e2e.mjs`。独立探测服务位于 observer，生产检查使用 `npm run verify:cloud` 和 `node scripts/check-observer.mjs --remote`。

```sh
npm ci
npm run db:local
npm run seed
npm run dev
```

浏览器打开 http://127.0.0.1:8792 。初始导入需要访问外部招聘板。seed 使用 INSERT OR IGNORE，只补缺失记录。测试定时刷新时，在另一终端执行以下命令。该接口只在本地开发环境启用。

```sh
curl 'http://127.0.0.1:8792/cdn-cgi/handler/scheduled'
npm run ops -- report
```

[Workers AI](https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/) 使用云端推理。开发时若未授权远程绑定，可用规则模式完成整个求职流程。请勿用真实个人资料进行测试。

## 测试

```sh
npm run check
npm test
npm run build
npm run smoke
node scripts/pilot-smoke.mjs
```

可选命令 `npm run study` 依赖未随仓库发布的内部经营研究脚本和资料，常规测试无需运行。

smoke 需要本地开发服务和 Google Chrome，浏览器报告截图位于 .local/local。线上可执行 `npm run smoke -- https://jobx.us/`，此时跳过模拟企业投稿和外跳测试。线上测试使用匿名示例并会计入页面访问、搜索和助手调用次数，不能据此推断自然用户增长。

## 面试题库

本地模拟使用 [独立示例题库](src/kit-demo.ts)。公开样题和模拟支付无需生产数据。正式题目、评分标准、参考答案与结账链接保存在 Cloudflare D1 的 `kit_catalogues` 表中。仓库仅提供表结构与[数据格式](src/kit-catalogue.ts)，不包含正式题库、订单或交付文件。

正式环境按订单版本读取题库，对照 Worker 配置中的 `JOBX_KIT_SHA256` 验证内容。缺失或校验失败时暂停新报价和结账，已付款订单按原流程重试。只有通过签名验证和付款检查的订单才能生成正式材料。免费样题不依赖这张表。

复用时准备自己的题库及 Stripe Payment Link，替换产品标识、支付链接 ID 和域名。将审核过的 UTF-8 JSON 放入 `.local/kit-private/catalogue.json`，用 `shasum -a 256` 计算文件摘要并更新 Worker 配置，另行配置 `JOBX_STRIPE_SIGNING` 密钥。迁移完成后运行下面的导入命令。省略 `--remote` 使用本地数据库，省略 `--import` 只回读校验。导入不会覆盖已有版本。

```sh
node --import tsx scripts/kit-catalogue.ts --import --remote
node --import tsx scripts/kit-catalogue.ts --remote
```

## 生产发布

配置已绑定现有 jobx-us 数据库、Workers AI、静态文件和两条自定义域名。复用项目时先替换域名、D1 ID、网页 canonical 和站点地图。使用有对应 Worker、D1、域名权限的 Cloudflare 账号。对现有数据库先确认备份和迁移影响。

```sh
npx wrangler whoami
npm run types
npm run build
npm run check
npm test
npx wrangler deploy --dry-run --minify
npm run db:remote
node --import tsx scripts/kit-catalogue.ts --remote
npm run deploy
node scripts/ops.mjs report --remote
```

只在新建空库时执行 `npm run seed -- --remote`。日常数据更新由 Cron 处理。上线前确认能够使用足够的定时任务 CPU、D1 和推理额度，设置预算告警。回滚代码可先检查 `npx wrangler deployments list`，按已验证版本执行 `npx wrangler rollback VERSION_ID`。代码回滚不改变 D1，迁移另行评估。不要将数据库转储、个人资料或令牌放进 public、dist 或版本库。使用 IndexNow 时需另行在 public 中提供自己域名的验证文件。

## 实现范围

- src/feeds.ts 以 [Ashby](https://developers.ashbyhq.com/docs/public-job-posting-api)、[Greenhouse](https://docs.greenhouse.io/job-board.html)、[Lever](https://github.com/lever/postings-api) 官方招聘板为来源，按标题和团队筛选，使用原站链接。各来源分别批量更新。失败时保留最近可用结果，7 天未核验的岗位自动退出公开列表。
- src/coach.ts 将最近 5 条消息各限制在 800 字符内，先清理常见联系方式。模型识别方向并给建议，职位来自公开库中按时间选出的最多 3,000 条记录。模型输出不得决定申请链接。每个网络地址每小时最多 15 次助手请求，全站每天最多尝试 150 次推理。模型超时、限额、结构校验失败时使用明确标注的规则匹配。
- src/market.ts 按来源、类别保存最多约 400 天公开招聘数量，每天以最后一次采样为准。两期比较仅用都存在的来源，两个时点至少各有 30 个样本且覆盖至少两个共同来源。岗位存量变化不等于新增就业或录用人数。
- src/forms.ts 和 migrations 将待审、公开和屏蔽状态分开。企业邮箱仅在私有审核表中。公开接口不提供审批权限。scripts/ops.mjs 默认操作本地库，线上命令显式使用 --remote。
- web 通过 esbuild 编译 TypeScript 与 CSS。修改前端后执行 npm run build。字体和品牌标识在本地提供，用户不必向图标服务披露访问记录。

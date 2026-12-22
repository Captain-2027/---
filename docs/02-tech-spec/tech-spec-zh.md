# 技术方案：招股书分析助手（中文对照）

## 商业背景摘要

我们把几百页的港股或 A 股招股书、年报，在 10 分钟内转成结构化、标注原文页码的分析，并给每个发行人和投资人一个固定 ID。

**问题。** 认真读完一份招股书，分析师要 1 到 3 天，大部分时间花在抄表格和翻风险因素上。通用聊天机器人容易混淆年份，也很少给出页码。基石和锚定投资人在不同文件里名字不统一，所以没法搜索一个投资人的历史记录。

**用户。** 先服务金融从业者（股票研究、买方、PE/VC、ECM 银行家），其次是做基本面研究的散户。

**成功指标（MVP 目标，在 10 份人工核对过的文件上测量）。**

| 指标 | 目标 | 测量方式 |
| --- | --- | --- |
| 完成首份分析的时间 | 500 页 PDF 少于 10 分钟 | 服务器记录从上传到看板就绪的时间 |
| 财务数字准确率 | 98% 的数字与原文一致 | 评测集，每份约 60 个数字 |
| 引用正确率 | 95% 的引用页确实包含该内容 | 评测集加问答抽查 |
| 投资人实体匹配 | 基石名称精确率 90%，召回率 85% | 每份港股文件人工标注投资人名单 |
| 为用户节省时间 | 初读从 1 到 3 天降到 1 小时以内 | 5 到 8 位试用用户前后对比 |
| 使用黏性 | 40% 试用用户两周内上传第二份文件 | 产品数据统计 |
| 每份文件成本 | 模型费用低于 1.5 美元 | API 用量日志 |

## 架构

网页应用只和一个 API 服务器通信；每份文件的重活在后台 worker 里跑，只有需要判断的步骤才调用 Claude。

![系统架构：只有四个环节调用 Claude，解析和校验用代码完成](architecture.png)

Web app (Next.js) · upload · cost estimate + Approve · dashboard · market panel · Q&A · investor review\
REST + SSE\
Market data (free) · Futu: HK real-time; · A-share: delayed\
API server (FastAPI) · auth, uploads, jobs, · dashboard data, caching\
Q&A service · retrieve chunks (pgvector) · Sonnet 5.5, citations on\
queue job (Redis)\
Analysis workers: one run per uploaded filing\
Parse · text, tables, · page numbers · no LLM\
Classify · find chapters · Haiku 5.5\
Extract · JSON per section · with page refs · Sonnet 5.5\
Validate · recompute ratios, · check subtotals · no LLM\
Tag entities · issuer + investor · IDs, group links · rules + Haiku 5.5\
read PDF\
write results\
Object storage (S3 / R2) · uploaded PDFs, page images\
PostgreSQL + pgvector · financials, chunks, entities, investor IDs\
calls Claude (Anthropic API) · external service

数据流：用户上传 PDF，API 在本地解析并显示预估费用。用户点“同意”之后任务才开始：worker 只把相关章节发给 Claude，再用代码核对数字，最后带页码存入数据库。看板和问答从 PostgreSQL 读取；行情板块通过 API 缓存读取免费港股行情。MVP 不做新闻。

## API 设计

REST API（HTTPS 上的 JSON）服务网页端；耗时任务异步执行，通过轮询或 SSE 汇报进度。所有接口需要登录，每份文件、分析和私有数据都只属于该用户的工作区。

| 接口 | 用途 | 输入 | 输出 | 大模型 / 外部调用 |
| --- | --- | --- | --- | --- |
| `POST /filings` | 上传招股书或年报 | PDF（最大 100 MB）、市场（港股或 A 股）、可选股票代码 | `filing_id`、页数、预估 token 和费用（美元） | 本地解析，还不调用大模型 |
| `POST /filings/{id}/analysis` | 用户点“同意”后开始分析 | 同意的费用上限 | `job_id` | 排队执行大模型流程；花费到上限即停止 |
| `GET /jobs/{job_id}`（SSE） | 分析进度 | 无 | 阶段、百分比、已用 token 和费用、错误 | 无 |
| `GET /filings/{id}/analysis` | 看板数据 | 板块（商业模式、财务、风险、可比公司） | 每个板块的 JSON，每条结论和数字都带 `page` 和 `quote` | 读取已存结果 |
| `GET /filings/{id}/pages/{n}` | 查看引用原文 | 页码 | 页面图片和文字，高亮引用片段 | 无 |
| `POST /filings/{id}/questions` | 追问（流式） | 问题（中文或英文）、对话 id | 带 `[页码, 原文]` 引用的回答 | 检索后开启引用调用 Claude Sonnet 5.5；计入已同意的费用上限 |
| `GET /companies/{id}/market` | 行情板块 | 区间（1 月、6 月、1 年、5 年） | 股价序列、最新报价 | 富途 OpenAPI（免费港股实时）；A 股用免费延迟源；缓存 5 秒 |
| `GET /companies/{id}/comps` | 可比公司 | 可选自定义可比名单 | 同业的收入、利润率、市盈率、EV/EBITDA | 大模型推荐同业，行情源提供价格 |
| `GET /filings/{id}/entities` | 本文件中的发行人和投资人 | 无 | 实体、建议 ID、所属集团、匹配置信度 | 大模型抽取加实体匹配 |
| `PATCH /entities/matches/{id}` | 确认、修正或拆分投资人匹配 | 目标实体 id 或“新建实体” | 更新后的匹配和审计记录 | 无 |
| `GET /investors?q=`（扩展） | 搜索投资人或集团 | 名称、是否含集团、筛选（行业、年份） | 历次基石和锚定认购记录 | 无 |

**每份文件的大模型流程。** (1) 解析：本地提取文字、表格和页码，不用大模型。(2) 预估：统计要发送章节的 token 并显示费用，用户点“同意”前不产生任何费用。(3) 用 Haiku 5.5 识别章节（业务、财务资料、风险因素、基石投资者、所得款项用途）。(4) 用 Sonnet 5.5 按固定 JSON 结构逐章抽取，只传该章节的页面。(5) 校验：用代码重算比率、核对小计，不一致就标出来而不是隐藏。(6) 问答先检索最相关的分块，再开启文档引用调用模型，保证每个回答都引用真实页码。

**外部服务。** Anthropic API（Claude Sonnet 5.5 和 Haiku 5.5，用 Daniel 的 API key）用于抽取和问答；一个向量模型用于检索；富途 OpenAPI 提供免费港股实时行情；A 股用免费源（长桥或 AKShare，大陆以外约延迟 15 分钟）；HKEXnews 和巨潮资讯只作为用户下载文件的链接（MVP 不做爬虫）。MVP 不接新闻源。

## 技术栈

后端用 Python，因为最好的 PDF 和表格工具都在 Python 生态；前端用 TypeScript。以下都是待 Daniel 确认的建议。

| 层 | 选型 | 理由 |
| --- | --- | --- |
| 前端 | Next.js（React、TypeScript）、Tailwind CSS、shadcn/ui | 做看板快，AI 生成代码支持好 |
| 图表和 PDF 阅读 | 股价用 TradingView Lightweight Charts；财务用 Recharts；原文页用 PDF.js | 免费，支持 K 线和高亮 |
| 后端 API | Python 3.12、FastAPI、Pydantic | 请求响应结构和大模型输出结构共用 |
| 后台任务 | Redis 加任务队列（ARQ） | 500 页文件的解析分析要几分钟 |
| PDF 解析 | PyMuPDF 提取文字和版面；pdfplumber 提取表格；扫描页用 PaddleOCR | 保证引用页码准确 |
| 数据库 | PostgreSQL 加 pgvector | 文件、财务、实体、向量都放一处 |
| 文件存储 | S3 兼容对象存储（Cloudflare R2 免费额度） | 存 PDF 和页面图片 |
| 大模型 | Anthropic Claude，用 Daniel 的 API key：章节抽取和问答用 Sonnet 5.5（每百万输入 / 输出 token 2 / 10 美元）；章节识别和名称规范化用 Haiku 5.5 | 价格是 Opus 的一半，支持按页引用；估计每份 500 页文件 0.5 到 1.5 美元，待用 2 份样本实测 |
| 费用控制 | 每次运行前统计 token、“同意”按钮、每份文件的花费上限 | 不点同意就不产生费用 |
| 向量模型 | 中英文多语言向量模型，小规模测试后选定 | 问答检索 |
| 实体匹配 | 规则加模糊匹配（RapidFuzz），难例交给 Claude，界面里人工确认 | 从第一天起就有稳定的投资人和集团 ID |
| 行情 | 港股：富途 OpenAPI LV1，海外用户免费实时（需开富途账户并运行 OpenD 网关；小账户最多订阅 100 只）。A 股：长桥或 AKShare，免费，大陆以外约延迟 15 分钟 | 免费；正式上线前需要转发授权 |
| 登录 | Supabase Auth | 免费额度，邮箱和 Google 登录 |
| 部署 | 前端 Vercel；API 和 worker 用 Railway 或 Render；Supabase Postgres；全部放美国或新加坡区域 | 免费或低价套餐；香港不在 Anthropic 支持地区名单内 |
| 监控 | Sentry 记录错误；每次大模型调用记一行日志（token、费用、延迟） | 跟踪每份文件成本 |

**数据模型（核心表）。** `filings`、`pages`、`chunks`（文字、页码、向量）、`sections`、`financial_items`（指标、期间、数值、单位、页码）、`companies`、`entities`（投资人或集团、标准名称、中英文别名）、`entity_relations`（母公司与子公司或基金）、`cornerstone_commitments`（文件、实体、金额、股数、禁售期、页码）、`entity_matches`（原始名称、实体、置信度、确认人）。

## Agent 就绪度

代码库的设置让 Claude Code 能完成大部分开发、测试和审查工作，每次合并都由人批准。

- **单一 monorepo：** `apps/web`（Next.js）、`apps/api`（FastAPI）、`workers/`（解析和大模型流程）、`packages/schemas`（API、提示词和前端共用的 JSON 结构）、`docs/`（提案、方案、决策记录）。
- **根目录和每个应用都有 CLAUDE.md：** 怎么运行、测试、检查代码；代码规范；引用规则（没有页码的数字不能出现）；agent 不能碰的东西（密钥、生产库迁移）。
- **一条命令搭环境：** `docker compose up` 启动 Postgres、Redis 和 API；`Makefile` 提供 `make dev`、`make test`、`make eval`、`make lint`。dev container 让云端 agent 用同样的环境。
- **agent 能看懂的快速反馈：** pytest 和 Vitest 单元测试，Ruff 和 mypy，ESLint 和 TypeScript 严格模式，2 分钟内跑完。
- **评测工具：** `make eval` 在 10 份样本文件上跑全流程，对照人工答案给数字准确率、引用正确率和实体匹配打分，agent 能判断提示词改动是否有效。
- **提示词即代码：** 所有提示词和输出结构放在 `workers/prompts/`，带版本号，像代码一样审查。
- **密钥和数据：** API key 放环境变量，仓库只放 `.env.example`，不放真实密钥。样本文件都是公开文件。
- **GitHub 流程：** issue 写清验收标准，方便 agent 认领；每个任务一个分支；GitHub Actions 在每个 PR 上跑检查、测试和评测；AI 代码审查加一位人工审查后才合并；合并到 `main` 自动部署到测试环境。

## MVP 决定和功能优先级

MVP 用最小预算跑通核心流程和测试，大范围用户需求以后再考虑。Daniel 于 2026 年 12 月 21 日确定：

- **技术栈：** Python 后端加 Next.js 前端。
- **模型：** 抽取和问答用 Claude Sonnet 5.5，简单步骤用 Haiku 5.5，用 Daniel 自己的 API key，放在环境变量里。
- **费用确认：** 每次分析先显示预估费用，用户点“同意”后才运行。
- **行情：** 只用免费源。港股通过富途 OpenAPI 实时；A 股在免费范围内尽量接近实时。
- **新闻：** MVP 不做。
- **部署：** 调用 Claude 的服务放美国或新加坡区域。

**功能优先级。** 每个功能标为 Metrics Mover（提升留存、转化等业务指标）、Customer Request（用户提出、维系信任的需求）或 Delight（用户没想到可以有的惊喜功能）。

| 功能 | 类型 | 阶段 |
| --- | --- | --- |
| 上传、解析，核心财务带页码引用 | Metrics Mover | MVP |
| 商业模式和风险总结 | Metrics Mover | MVP |
| 带引用的追问 | Metrics Mover | MVP |
| 投资人和发行人打标，给稳定 ID | Metrics Mover | MVP |
| 预估费用和“同意”按钮 | Customer Request | MVP |
| 可比公司表 | Customer Request | MVP |
| 行情板块（股价图、港股实时报价） | Customer Request | MVP |
| 点任意数字直接打开原文页并高亮 | Delight | MVP |
| 小计或比率对不上时自动标红 | Delight | Stretch |
| 按投资人搜索历次基石记录 | Metrics Mover | Stretch |
| 新闻 | Customer Request | Later |

**主要用户：** 先做金融专业人士，专业版流程跑通之后再做散户。

**数据可信度规则。** 每条投资人记录都带来源和可信等级。只有经过核实的数据进入主数据库：公开招股书、配发结果公告，以及团队自己系统导出的订单簿或路演记录。未经核实的信息（市场传闻、未确认的消息）单独存放在隔离区，不合并进实体 ID，也不出现在搜索结果里；只有和可靠来源核对一致后才能转入主库。私有认购数据不在 MVP 范围内。

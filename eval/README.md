# 评测集标注格式

状态：草案 · 2026-12-27 按 demo 的经验修改（STATUS 待确认 #8）

评测集是一组人工核对过的「标准答案」。评测脚本让系统跑这些招股书，再把结果和标准答案对比打分，这样改了提示词或换了模型，就能知道变好还是变差。脚本还没写，等标准答案有了再写。

## 评测集测什么

每个必填文件对应技术规格里的一项成功指标。选填文件用来覆盖其他 MVP 功能，有就多测一项，没有不影响主要指标。

| 测什么 | 目标 | 用到的文件 | 必填 / 选填 |
| --- | --- | --- | --- |
| 财务数字准确率 | 98% | `financials.csv` | 必填 |
| 引用页码正确率 | 95% | `financials.csv`、`qa.csv` 里的页码 | 必填 |
| 问答找对页 | 90% | `qa.csv` | 必填（只需 2 份招股书） |
| 投资人识别 | 精确率 90%，召回率 85% | `investors.csv` + `entities.csv` | 必填 |
| 章节分类 | 先观察，跑一次后定目标 | `chapters.csv` | 必填 |
| 风险点 | 先观察 | `risks.csv` | 选填 |
| 行业章节里的竞争对手 | 先观察 | `competitors.csv` | 选填 |
| 发售信息和募资用途 | 先观察 | `filing.yaml` 的 `offering` | 选填 |
| 商业模式总结 | 先观察 | `filing.yaml` 的 `business` | 选填 |

分析用时和每份成本不用标注，跑评测时自动记录。

**demo 的经验：** 另一个 Claude 拿 7 份新招股书核对了约 1,600 条，数字或事实错的有 6 条，说法会误导人的有 74 条，例如少了前提、混了期间。所以除了数字，也要抽查句子，见「评分怎么算」里的「句子会不会误导」。

**规模：** 前期（Alpha 阶段）先做 5 份港股英文招股书，每份填齐必填文件，以后再扩到 10 份。其中 2 份再加标问答，每份 15 道，共 30 道，中英文各一半。

**怎么标：** Claude 先预标，人对着 PDF 逐行复核，详见文末「标注流程」。

## 目录结构

```
eval/
  README.md              本文件
  entities.csv           投资人 ID 表（所有招股书共用一份）
  filings/
    _template/           空模板，新建一份时整个复制
    hk-01234/            一份招股书一个文件夹，名字 = filing_id
      filing.yaml        基本信息（必填）
      chapters.csv       章节和页码（必填）
      financials.csv     财务数字（必填）
      investors.csv      投资人（必填）
      qa.csv             问答（只有选中的 2 份要填）
      risks.csv          风险点（选填）
      competitors.csv    竞争对手（选填）
  pdfs/                  招股书 PDF，不提交到仓库，按 filing.yaml 里的链接下载
```

## 通用规则（先读这几条）

1. **页码是 PDF 的物理页码**：从 1 开始，就是 PDF 阅读器页码框里显示的数字。不用页脚印的页码，附录的页脚是 I-23 这种，对不上。
2. **用最终版招股书**（Prospectus），不用申请版本（Application Proof）或聆讯后资料集（PHIP）。记下披露易的链接和文件的 SHA-256，保证两个人和评测脚本用的是同一个文件，否则页码会错位。如果披露易把招股书拆成了多个 PDF，按顺序合并成一个再标，链接按顺序全部列上。
3. **Claude 预标，人逐行复核**。每一行都要有人对着 PDF 核过，才算标准答案。`filing.yaml` 的 `prefill` 写明预标用的模型和方法。问答题目也由 Claude 起草，人修改审核。原因：我们的产品本身就用 Claude，没复核过的 Claude 输出当标准答案，评测测的就成了「像不像 Claude」，测不出对错。
4. **「没披露」和「是 0」分开**：招股书里没有这个数，写 `NA`；表格里写的是「–」或 nil，写 `0`。系统遇到 `NA` 应该留空，编了一个数要单独记为「编造」。
5. **数字照表格原样抄**：去掉千分位逗号，括号写成负号，例如 `(1,234,567)` 写 `-1234567`。币种和单位倍数另填。
6. **复核完的才算数**：复核人写进 `filing.yaml` 的 `verified_by`，评测脚本只用写了 `verified_by` 的招股书。
7. **只用披露易（HKEXnews）上的公开文件**，不写任何非公开信息。
8. **CSV 用 UTF-8 编码、英文逗号分隔**。用 Excel 编辑的话，另存为「CSV UTF-8」。一个格子里要填多个值时，用英文分号 `;` 隔开，例如 `245;246`。

下面的示例都是格式示意，公司和数字是虚构的。

## 1. filing.yaml（必填）

```yaml
# 必填
filing_id: hk-00000            # hk- 加 5 位股票代码，和文件夹名一致
stock_code: "00000"            # 加引号，保留前面的 0
company: Example Holdings Limited   # 封面上的英文公司名
doc_type: prospectus           # MVP 只有 prospectus
language: en                   # MVP 只有 en
prospectus_date: 2026-06-20    # 封面日期
source_urls:                   # 披露易 PDF 链接；拆成多个文件时按顺序全部列上
  - https://www1.hkexnews.hk/listedco/listconews/sehk/2026/0620/xxxx.pdf
pdf_sha256: ""                 # 合并后的 PDF 跑 sha256sum 得到
pdf_pages: 612                 # PDF 总页数
reporting_currency: RMB        # 财务报表的币种：RMB / HKD / USD
split: test                    # dev 或 test，见下方说明
has_cornerstone: true          # 没有基石投资人写 false
annotated_by: Yunnie           # 谁做的预标或标注
annotated_at: 2026-12-28
verified_by: ""                # 复核人，逐行复核完再填
prefill: ""                    # 预标用的模型和方法，例如「Opus，直接读 PDF」；没预标写 none

# 选填
company_zh: ""                 # 中文公司名
listing_date: ""
industry: ""
board: main                    # main / 18A（未盈利生物科技）/ 18C（特专科技）
notes: ""
offering: {}                   # 见第 8 节
business: {}                   # 见第 8 节
```

**dev 和 test：** 前期 5 份里挑 1 份标 `dev`，调提示词时可以随便看它的错误；其余 4 份标 `test`，只看分数，不针对单份去改提示词。扩到 10 份后改为 2 份 `dev`。这样分数能反映系统在没见过的招股书上的表现。问答用的 2 份标 `test`。

`test` 要挑 demo 没用过的招股书，也就是 `apps/demo/data/filings.json` 那 34 份以外的。做 demo 时，提示词在其中 11 份上改过（02636、09856、03671、03364、00054、06731、09607、06157、06727、07682、02437），选页规则在全部 34 份上量过。

## 2. chapters.csv（必填）

每一章一行，附录也要。

起始页可以先从 PDF 自带的书签填，下面的命令会列出级别、标题和物理页码。系统用的也是这些书签，所以人要对着目录和每章第一页核一遍，不能直接当标准答案。

```bash
python3 -c "import pymupdf, sys; [print(*x) for x in pymupdf.open(sys.argv[1]).get_toc()]" 招股书.pdf
```

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `chapter_key` | 是 | 从下表选；不在表里的章节写 `other` |
| `title` | 是 | 章节标题原文 |
| `start_page` | 是 | 起始的物理页码 |
| `end_page` | 是 | 结束的物理页码 |

| `chapter_key` | 对应章节 | demo 里的 `key` |
| --- | --- | --- |
| `summary` | Summary | `summary` |
| `risk_factors` | Risk Factors | `risk` |
| `industry_overview` | Industry Overview | `industry` |
| `history` | History, Reorganization and Corporate Structure（Pre-IPO 投资在这里） | `history` |
| `business` | Business | `business` |
| `financial_information` | Financial Information | `financial` |
| `use_of_proceeds` | Future Plans and Use of Proceeds | `proceeds` |
| `cornerstone_investors` | Cornerstone Investors | `cornerstone` |
| `accountants_report` | Appendix I Accountants' Report | `accountants` |
| `other` | 其他所有章节 | 其余的 |

```csv
chapter_key,title,start_page,end_page
other,Expected Timetable,3,5
summary,Summary,12,35
risk_factors,Risk Factors,52,110
business,Business,180,260
financial_information,Financial Information,330,400
accountants_report,Appendix I Accountants' Report,480,560
```

## 3. financials.csv（必填）

一个数字一行，每份大约 60 行：下表 12 个核心指标 × 招股书给出的所有期间（通常 3 个完整财年加最近一期中期）。时间够的话再加选填指标和分部收入。

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `metric` | 是 | 从指标表里选 |
| `segment` | 否 | 分部、产品或地区收入时填，照原文写；留空表示整个公司 |
| `period_end` | 是 | 期末日期，如 `2024-12-31` |
| `months` | 是 | 期间长度：全年 `12`，中期 `6`；资产负债表这种时点数写 `0` |
| `value` | 是 | 照表格原样抄的数字，括号写负号；没披露写 `NA`，表格是「–」写 `0` |
| `unit` | 是 | `RMB` / `HKD` / `USD` / `%` / `x`（倍数） |
| `scale` | 是 | 表头的倍数：`RMB'000` 写 `1000`，`RMB million` 写 `1000000`，百分比写 `1` |
| `page` | 是 | 这个数所在的物理页码，优先用会计师报告（附录一）里的页 |
| `alt_pages` | 否 | 同一个数还出现在哪些页（如 Summary、Financial Information），系统引用这些页也算对 |
| `row_label` | 是 | 表格里这一行的原文，方便复核 |
| `note` | 否 | 备注，例如「经重述」 |

**指标表**

| `metric` | 中文 | 常见英文行名 | 必标 |
| --- | --- | --- | --- |
| `revenue` | 收入 | Revenue | 是 |
| `cost_of_sales` | 销售成本 | Cost of sales / Cost of revenue | 是 |
| `gross_profit` | 毛利 | Gross profit | 是 |
| `rd_expenses` | 研发开支 | Research and development expenses | 是 |
| `profit_before_tax` | 除税前利润 | Profit/(loss) before taxation | 是 |
| `net_profit` | 年内利润 | Profit/(loss) for the year/period | 是 |
| `net_profit_attributable` | 归母利润 | Attributable to owners/equity shareholders of the Company | 是 |
| `total_assets` | 总资产 | Total assets | 是 |
| `total_liabilities` | 总负债 | Total liabilities | 是 |
| `total_equity` | 总权益 | Total equity | 是 |
| `cash_and_equivalents` | 现金及现金等价物 | Cash and cash equivalents | 是 |
| `operating_cash_flow` | 经营活动现金流净额 | Net cash generated from/(used in) operating activities | 是 |
| `selling_expenses` | 销售开支 | Selling and distribution expenses | 否 |
| `admin_expenses` | 行政开支 | Administrative expenses | 否 |
| `income_tax` | 所得税 | Income tax expense | 否 |
| `adjusted_net_profit` | 经调整净利润（非国际财务报告准则） | Adjusted net profit (non-IFRS measure) | 否 |
| `investing_cash_flow` | 投资活动现金流净额 | Net cash used in investing activities | 否 |
| `financing_cash_flow` | 融资活动现金流净额 | Net cash generated from financing activities | 否 |
| `net_current_assets` | 流动资产净值 | Net current assets/(liabilities) | 否 |
| `gross_margin` | 毛利率（招股书写明的） | Gross profit margin | 否 |
| `top5_customers_pct` | 前五大客户收入占比 | Revenue from five largest customers | 否 |
| `largest_customer_pct` | 最大客户收入占比 | Revenue from largest customer | 否 |
| `top5_suppliers_pct` | 前五大供应商采购占比 | Purchases from five largest suppliers | 否 |

```csv
metric,segment,period_end,months,value,unit,scale,page,alt_pages,row_label,note
revenue,,2024-12-31,12,1234567,RMB,1000,490,18;335,Revenue,
cost_of_sales,,2024-12-31,12,-801234,RMB,1000,490,,Cost of sales,
net_profit,,2024-12-31,12,-45678,RMB,1000,490,,Loss for the year,
total_assets,,2025-06-30,0,3456789,RMB,1000,492,,Total assets,
rd_expenses,,2023-12-31,12,NA,RMB,1000,490,,,招股书未单列研发开支
revenue,Cloud services,2024-12-31,12,456789,RMB,1000,520,,Cloud services,
top5_customers_pct,,2024-12-31,12,45.3,%,1,215,,Our five largest customers,
```

**多个公司口径：** 只标合并报表（集团）口径的数字，不标公司层面（Company level）的资产负债表。

## 4. investors.csv（必填）

一个投资人在这份招股书里一行。MVP 必标基石投资人；Pre-IPO 投资人选标。

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `role` | 是 | `cornerstone`（基石）或 `pre_ipo`（Pre-IPO，选标） |
| `raw_name` | 是 | Cornerstone Investors 章节里写的认购主体全名，照原文。认购表里常用简称，全名在表后逐家介绍的地方；简称记到 `entities.csv` 的 `aliases` |
| `entity_key` | 是 | 对应 `entities.csv` 里的 ID；新投资人先在 `entities.csv` 加一行 |
| `amount` | 是 | 认购金额，写完整数字，如 US$30 million 写 `30000000` |
| `currency` | 是 | `USD` / `HKD` / `RMB` |
| `page` | 是 | 写这个投资人金额的物理页码 |
| `shares` | 否 | 认购股数 |
| `shares_basis` | 否 | 股数按哪个价格算：`low` / `mid` / `high`（发售价下限 / 中间价 / 上限） |
| `lockup_months` | 否 | 禁售期月数，通常是 6 |
| `note` | 否 | 例如「通过 QDII 认购」 |

```csv
role,raw_name,entity_key,amount,currency,page,shares,shares_basis,lockup_months,note
cornerstone,Example Capital Fund SPC – Example Segregated Portfolio,ent_example_capital_fund,30000000,USD,412,,,6,
cornerstone,Sample Investment Limited,ent_sample_investment,20000000,USD,413,,,6,
```

没有基石投资人的招股书：文件只留表头，并在 `filing.yaml` 写 `has_cornerstone: false`。系统应该返回空列表。

## 5. entities.csv（必填，所有招股书共用一份）

给每个投资人一个固定 ID，用来测「不同招股书里的同一个投资人，系统能不能认成同一个」。

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `entity_key` | 是 | `ent_` 加英文短名，小写加下划线，定了就不改 |
| `canonical_name` | 是 | 标准英文全名 |
| `aliases` | 否 | 在不同招股书里出现过的其他写法，用 `;` 隔开 |
| `investor_type` | 否 | `sovereign` / `asset_manager` / `corporate` / `family_office` / `insurance` / `other` |
| `parent_key` | 否 | 母公司或管理人的 `entity_key`（集团关联是加分项，先不用填） |
| `note` | 否 | |

**怎么算同一个投资人（草案，STATUS 待确认 #15）：** MVP 按认购主体算，也就是招股书里签基石协议的那个法人。同一个管理人旗下不同的基金算不同的 ID，以后用 `parent_key` 连到管理人。写法不同但是同一个法人（大小写、Ltd 和 Limited、多了个括号说明）算同一个 ID，把其他写法记到 `aliases`。内地公司没有正式英文名，不同招股书翻译可能不一样，这时看中文全名，中文名也记到 `aliases`。demo 用的是同一条规则。

```csv
entity_key,canonical_name,aliases,investor_type,parent_key,note
ent_example_capital_fund,Example Capital Fund SPC,Example Capital Fund SPC – Example Segregated Portfolio,asset_manager,,
ent_sample_investment,Sample Investment Limited,Sample Investment Ltd.,corporate,,
```

## 6. qa.csv（只有选中的 2 份必填）

每份 15 道题，中英文大约各半。

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `id` | 是 | `q01` 到 `q15` |
| `lang` | 是 | `zh` 或 `en`，问题的语言 |
| `category` | 是 | 见下表 |
| `question` | 是 | 问题，可由 Claude 起草，人修改审核 |
| `answer` | 是 | 标准答案，简短准确，可由 Claude 预标、人复核；`unanswerable` 题写「招股书未披露」 |
| `answer_pages` | 是 | 回答需要用到的所有物理页码，用 `;` 隔开；`unanswerable` 题留空 |
| `alt_pages` | 否 | 其他也能回答这道题的页 |
| `key_facts` | 否 | 答案必须包含的要点或数字，用 `;` 隔开，人工判分时对照 |
| `difficulty` | 否 | `easy` / `medium` / `hard` |
| `note` | 否 | |

| `category` | 问什么 | 每份建议题数 |
| --- | --- | --- |
| `financial` | 财务数字和变化原因 | 4 |
| `business` | 业务模式、产品、客户 | 3 |
| `risk` | 风险因素 | 2 |
| `offering` | 发售、募资用途、基石投资人 | 2 |
| `cross_chapter` | 要结合两个以上章节才能回答 | 2 |
| `unanswerable` | 看起来合理，但招股书里确实没有 | 2 |

**出题要求：**

- 用真实用户会问的说法，不照抄章节标题或原文句子，否则太容易命中，测不出东西。
- 一道题只问一件事（`cross_chapter` 除外）。
- `unanswerable` 题要像真问题，例如「公司预计 2027 年收入多少」（港股招股书一般不给盈利预测）、「上市首日涨了多少」（招股书发布时还没发生）。系统应该回答没有披露，而且不能编出处。
- 中文题问的是英文招股书，标准答案用中文写。

```csv
id,lang,category,question,answer,answer_pages,alt_pages,key_facts,difficulty,note
q01,zh,financial,公司 2024 年收入增长的主要原因是什么？,云服务客户数增加，平均每客户收入提高,352,18,云服务客户数增加;平均每客户收入提高,medium,
q02,en,offering,How much of the net proceeds will go to R&D?,About 40% of the net proceeds,301,,40%,easy,
q03,zh,unanswerable,公司预计 2027 年收入是多少？,招股书未披露,,,,easy,
```

## 7. 选填：risks.csv 和 competitors.csv

**risks.csv**：下表每个风险都要填一行，写有或没有。这样既测系统能不能找出风险，也测会不会把没有的风险说成有。判断标准：Risk Factors 章节里有专门一条讲这个风险，就写 `yes`。

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `flag` | 是 | 从下表选，每个都要有一行 |
| `present` | 是 | `yes` / `no` |
| `page` | `yes` 时必填 | 那一条风险所在的物理页码 |
| `note` | 否 | |

| `flag` | 风险 |
| --- | --- |
| `customer_concentration` | 客户集中 |
| `supplier_concentration` | 供应商集中 |
| `related_party` | 依赖关联交易 |
| `net_losses` | 报告期内亏损 |
| `negative_operating_cash_flow` | 经营现金流为负 |
| `receivables` | 应收账款回收 |
| `vie_structure` | 合约安排（VIE） |
| `regulatory_license` | 牌照和行业监管 |
| `litigation` | 诉讼 |
| `sanctions_trade` | 制裁和出口管制 |
| `controlling_shareholder` | 控股股东控制 |

**competitors.csv**：Industry Overview 章节里点到的竞争对手，一个一行。港股招股书经常把竞争对手写成「Company A」，这种也要记，标成匿名。

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `name` | 是 | 原文写法，如 `Company A` |
| `anonymised` | 是 | `yes` / `no` |
| `page` | 是 | 物理页码 |
| `note` | 否 | 例如招股书给的简介「a listed company in Shenzhen」 |

## 8. 选填：filing.yaml 里的 offering 和 business

```yaml
offering:
  offer_price_low: 10.00       # 定价发行时上下限写一样
  offer_price_high: 12.00
  price_currency: HKD
  shares_offered: 50000000     # 全球发售股数，不含超额配股权
  page: 8
  use_of_proceeds:             # Future Plans and Use of Proceeds 章节
    - purpose: R&D
      pct: 40
      page: 301
    - purpose: Sales and marketing
      pct: 30
      page: 301

business:
  key_points:                  # 商业模式总结里应该提到的 3–6 个要点
    - text: 主要收入来自企业客户的云服务订阅
      page: 182
    - text: 前五大客户占 2024 年收入约 45%
      page: 215
```

## 评分怎么算

评分脚本由 Claude 写、Yunnie 审，打分规则如下。每个指标单独算，不合成一个总分。

| 指标 | 怎么算 | 目标 |
| --- | --- | --- |
| 财务数字准确率 | 按（`metric`、`segment`、`period_end`、`months`）配对。系统给出值的行里，值对的比例 | 98% |
| 财务数字覆盖率 | 标准答案里，系统给出了值的比例 | 先观察 |
| 编造数 | 标准答案是 `NA`，系统却给了数的行数 | 越少越好 |
| 财务引用正确率 | 系统给的页码在 `page` 或 `alt_pages` 里，或者那一页的文字里找得到这个数 | 95% |
| 问答找对页 | `answer_pages` 每一页都在系统发给 Claude 的页里（同一内容在 `alt_pages` 的页也算）；`unanswerable` 题不算 | 90% |
| 问答引用正确率 | 系统引用的页都在 `answer_pages` 或 `alt_pages` 里；不在的人工看一遍 | 95% |
| 问答答案正确率 | 30 道题人工判，对照 `key_facts` | 先观察 |
| 不该答的题 | `unanswerable` 题里，系统说没披露、也没编出处的比例 | 先观察 |
| 基石投资人提取 | 名字归一化后和 `raw_name` 或 `aliases` 配对，算精确率和召回率 | 精确率 90%，召回率 85% |
| 投资人跨招股书归并 | 两两比较：标准答案里同一个 ID 的两条记录，系统是不是也给了同一个 ID | 先观察 |
| 基石认购金额 | 配对上的投资人里，金额和币种都对的比例 | 先观察 |
| 章节分类 | 每个 `chapter_key`，起止页差 1 页以内算对 | 先观察 |
| 句子会不会误导 | 每份随机抽 20 句人工看：数字没错，但少了改变意思的前提、混了期间、换了主语或说得比原文重，都算误导 | 先观察 |
| 风险、竞争对手、募资用途 | 有标注时，分别算精确率和召回率 | 先观察 |

**数字怎么比**

- 都换算成同一单位后比较（`value × scale`）。
- 系统给的数字比原文粗（例如原文 `RMB'000`，系统写 1,234.6 million），差额不超过系统数字最后一位的一半就算对。但单位不能粗于百万。
- 币种不同算错。
- 成本和费用类按绝对值比，因为有的表格写括号、有的不写；利润和现金流类要比正负号。

**名字怎么比**：不分大小写，去掉标点，`Ltd`、`Ltd.` 和 `Limited` 视为一样，`Co` 和 `Company` 视为一样。评分脚本自己写这套规则，不复用产品代码，否则产品代码的错误会被评分一起掩盖掉。

**评分脚本自己先验一遍：** 把标准答案本身当系统输出喂进去，分数应该接近 100%；喂一个空输出，应该全部记为「缺失」，而不是「答错」。两样都对，脚本才算能用。

**跑失败的单独记：** 某份招股书因为超时、API 报错没跑完，记为「运行失败」单独列出，不算进准确率。

**跑几次：** 日常改提示词跑 1 次。要做决定时（比如要不要加向量检索）跑 3 次，看平均值和波动。

**样本量提醒：**

- 30 道问答，90% 这个结果本身大约有正负 10 个百分点的误差。如果找对页的比例落在 80% 到 90% 之间，先把问答补到 60 道再决定要不要加向量检索。
- 前期 5 份大约有 300 个财务数字，够看 98% 这个目标。基石投资人大约只有 30 到 50 个，精确率和召回率的误差在正负 10 个百分点左右，只能看大致水平；扩到 10 份后的数字更准。

## 挑招股书的建议

前期挑 5 份：

- 港股主板英文最终版招股书，来自披露易。公司重新招股的，用最新一份。
- 不在 demo 用过的 34 份里（见第 1 节的 dev 和 test）。
- 行业和规模要分散；至少 1 份未盈利（18A 生物科技或亏损的科技公司），至少 1 份有 VIE 结构；报表币种不止一种更好。
- 至少一半是 2026 年上市的。太有名的老公司，模型可能凭记忆就答对了，测不出系统有没有真的读文件。
- 3 到 4 份有基石投资人，至少 1 份没有，测系统会不会凭空编出投资人。demo 看过的 34 份里有 24 份有。
- 尽量让几个基石投资人在 2 份以上招股书里都出现，最好写法还不完全一样，这样才能测跨招股书归并。常见的名字可以在 `apps/demo/data/investors.json` 里找，例如易方达、广发基金。
- 至少 1 份超过 500 页，用来测分析用时。
- 做问答的 2 份：1 份盈利、1 份亏损，章节结构典型。

## 标注流程

分工按 STATUS：Yunnie 挑文件；Claude 预标、起草题目、写格式检查和评分脚本；Daniel 审核题目、复核标准答案。

1. **挑文件**：Yunnie 挑好 5 份，把披露易链接发给 Claude。
2. **预标**：Claude 复制 `filings/_template/`，改名为 `filing_id`，下载 PDF 放进 `pdfs/`（不提交），预标 `chapters.csv`、`financials.csv`、`investors.csv` 和选填文件，新投资人同时加进 `entities.csv`。
   - 预标不用产品自己的抽取流程和提示词，最好也换一个模型，例如让 Opus 直接读 PDF。否则产品出的错，预标很可能也错在同一个地方，复核时更难发现，分数也会虚高。
   - 每一行都带页码和 `row_label`，复核时能直接翻到那一页。
   - 预标结果先单独提交一次，人工改完再提交。两次提交的差异就是预标错的地方，也顺便知道 Claude 预标的错误率。
3. **问答**：Claude 按上面的题型分配和出题要求起草 30 道题，同时预标 `answer`、`answer_pages` 和 `key_facts`。Daniel 逐题修改审核：
   - Claude 起草的题容易照着原文出，措辞和原文很像，章节一下就能找到，测不出东西。审核时重点把措辞改成真实用户的问法。
   - 删掉太简单或重复的题，补上用户会问、但 Claude 没想到的题。
   - `unanswerable` 题要人确认招股书里确实没有。
4. **复核**：Daniel 对着 PDF 逐行看，不是抽查。错的直接改，看完写上 `verified_by`。
5. **复核质量抽查**（建议）：从 1 份招股书里抽 20 个财务数字，由 Yunnie 不看预标独立标一遍，再和复核后的结果比。对不上的多，说明复核时容易顺着预标看过去，要再过一遍。
6. **格式检查**：脚本（格式定下来后写）检查字段、取值和页码范围，并做勾稽检查：收入减销售成本等于毛利，总资产等于总负债加总权益。对不上的行提示人再看。
7. 每标完几份开一个 PR。

**工作量：** 有了预标，人工主要是复核。每份大约 1 小时（章节 10 分钟、财务 30–45 分钟、投资人 10 分钟）；问答审题加复核，每份大约 40 分钟。前期 5 份总共大约 6 小时。

## 改格式

格式定下来后再改字段，要在这里写明改了什么，并同步改模板和评分脚本。改格式前后的分数不能直接比。

| 日期 | 谁 | 改动 |
| --- | --- | --- |
| 2026-12-27 | Yunnie | 按 demo 的经验改：「问答章节命中率」改成「问答找对页」；章节起止页可以从书签预填；加「句子会不会误导」抽查；`test` 不用 demo 用过的 34 份；挑文件改由 Yunnie 负责。字段没有变 |
| 2026-12-23 | Yunnie | 前期改为 5 份；改为 Claude 预标、人工逐行复核；问答题目改为 Claude 起草、人工修改审核 |
| 2026-12-22 | Yunnie | 草案 |

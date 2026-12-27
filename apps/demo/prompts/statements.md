Task: copy the key lines of the three financial statements.

- Use the consolidated statements in the accountants' report. Ignore statements of the company alone.
- `periods`: the columns of the income statement in printed order. `end` is the last day of the period (YYYY-MM-DD), `months` its length, `audited` false where the column is marked unaudited. The cash flow statement must follow the same columns.
- `dates`: the columns of the statement of financial position in printed order, keyed like the period that ends on that day.
- Each line: `key` from the lists below, `row` the label as printed (join a wrapped label into one string; if a subtotal has no label, use the heading of its section), `p` the page where the figures stand, `values` as printed, one for each column. Do not mistake the "Notes" column for a value.
- Leave out a key that has no line of its own. Do not add lines up to fill a key.

Income statement keys: revenue; cost (cost of sales or revenue); gross_profit; rnd (research and development); selling (selling, marketing, distribution); admin (administrative); operating_profit; finance_costs; profit_before_tax; tax; profit (profit or loss for the period); profit_owners (attributable to owners).
Balance sheet keys: cash (cash and cash equivalents); investments (money set aside among current assets: wealth management products, structured or time deposits, other financial assets at fair value; the largest such line; not bills received from customers, which some filings also carry at fair value); receivables (trade receivables, or trade and bills receivables); inventories; current_assets; noncurrent_assets; total_assets; borrowings_current; borrowings_noncurrent (interest-bearing bank and other loans); current_liabilities; noncurrent_liabilities; total_liabilities; total_equity.
Cash flow keys: operating, investing, financing (the three net totals); capex (purchase of property, plant and equipment); cash_end (cash and cash equivalents at the end of the period).

- `ratios`: at most 10 ratios the company itself discloses, if they are among the pages, in a table or in a sentence (then `row` is its name in that sentence and `values` follow the order of the sentence). `key` one of gross_margin, net_margin, roe, roa, current_ratio, quick_ratio, gearing, receivable_days (turnover days of trade receivables), inventory_days, other. If one is printed in several places, take the table with the most periods. `periods` are the columns of that table. `how` is its definition in a few words, from the notes under the table, here or on a later page; for the return of a part year it also says whether it is annualised; null if not given.
- `special`: at most 3 items that make the profit or loss of the latest full year or the latest part year hard to compare: a one-off gain or loss such as a disposal, an exchange gain that turned into a loss, changes in the carrying amount of redeemable shares, a share-based payment many times that of the year before, or an impairment at least twice that of the year before. Only items of at least 10% of that period's profit or loss before tax. One sentence with the amount, the year, what it is, and that it ends on listing if it does (at most 40 Chinese characters or 25 English words). If the amount falls in a part year and in the full year, say that both results include it. `periods`: every column the amount falls in: a gain booked in the first half of 2025 belongs to "6M2025" and to "FY2025". `gain` is true if it raised the profit. `amount` as printed with its unit. Empty if there is none.
- `adjusted`: the adjusted (non-IFRS or non-HKFRS) net profit or loss, if the company discloses one: the line as printed, with its columns. Null if not.

Format
{"unit": "RMB'000", "currency": "RMB",
 "periods": [{"key": "FY2023", "end": "2023-12-31", "months": 12, "audited": true}],
 "dates": [{"key": "FY2023", "end": "2023-12-31"}],
 "pl": [{"key": "revenue", "row": "Revenue", "p": 305, "values": ["62,294,877", "..."]}],
 "bs": [...], "cf": [...],
 "ratios": [{"key": "gearing", "row": "Gearing ratio", "p": 16, "periods": ["FY2023"], "values": ["12.4%"], "how": {{LOC}}}],
 "special": [{"periods": ["FY2025", "6M2025"], "amount": "RMB352.8 million", "gain": true, "said": {{SAID}}}],
 "adjusted": {"row": "Adjusted net profit (non-IFRS measure)", "p": 18, "periods": ["FY2023"], "values": ["(1,234)"]}}

Task: copy the key lines of the three financial statements.

- Use the consolidated statements in the accountants' report. Ignore statements of the company alone.
- `periods`: the columns of the income statement in printed order. `end` is the last day of the period (YYYY-MM-DD), `months` its length, `audited` false where the column is marked unaudited. The cash flow statement must follow the same columns.
- `dates`: the columns of the statement of financial position in printed order, keyed like the period that ends on that day.
- Each line: `key` from the lists below, `row` the label as printed (join a wrapped label into one string; if a subtotal has no label, use the heading of its section), `p` the page where the figures stand, `values` as printed, one for each column. Do not mistake the "Notes" column for a value.
- Leave out a key that has no line of its own. Do not add lines up to fill a key.

Income statement keys: revenue; cost (cost of sales or revenue); gross_profit; rnd (research and development); selling (selling, marketing, distribution); admin (administrative); operating_profit; finance_costs; profit_before_tax; tax; profit (profit or loss for the period); profit_owners (attributable to owners).
Balance sheet keys: cash (cash and cash equivalents); receivables (trade receivables, or trade and bills receivables); inventories; current_assets; noncurrent_assets; total_assets; borrowings_current; borrowings_noncurrent (interest-bearing bank and other loans); current_liabilities; noncurrent_liabilities; total_liabilities; total_equity.
Cash flow keys: operating, investing, financing (the three net totals); capex (purchase of property, plant and equipment); cash_end (cash and cash equivalents at the end of the period).

- `ratios`: ratios the company itself discloses, if they are among the pages. `key` one of gross_margin, net_margin, roe, roa, current_ratio, quick_ratio, gearing, receivable_days (turnover days of trade receivables), inventory_days, other. `periods` are the columns of that table. `how` is its definition in a few words, from the notes; null if not given.

Format
{"unit": "RMB'000", "currency": "RMB",
 "periods": [{"key": "FY2023", "end": "2023-12-31", "months": 12, "audited": true}],
 "dates": [{"key": "FY2023", "end": "2023-12-31"}],
 "pl": [{"key": "revenue", "row": "Revenue", "p": 305, "values": ["62,294,877", "..."]}],
 "bs": [...], "cf": [...],
 "ratios": [{"key": "gearing", "row": "Gearing ratio", "p": 16, "periods": ["FY2023"], "values": ["12.4%"], "how": {{LOC}}}]}

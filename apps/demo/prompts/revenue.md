Task: show where revenue comes from.

- `periods`: the columns of the revenue tables, in printed order.
- `by_product`: the breakdown of revenue by product, service or segment. Copy it from one table on one page. If there are several, take the one that adds up to the total revenue of the company, by product or service; by business line or use only when there is none. `row` is the label as printed (for a line that is only called "Subtotal", the heading of its group); `name` is a short label for a chart (at most 10 Chinese characters). `values` are the amounts and `pct` the percentages of total revenue, in the order of `periods`. Mark a line that is part of the line above with `"sub": true`. If one line makes more than 90% of revenue and another table splits it, add its parts right below it with `"sub": true` and their own `p`; give them `pct` only where it is a share of total revenue. At most 10 lines. `total` is the total line of the same table.
- `by_region`: the same for the breakdown by geography, from a table whose lines are places (often only in the notes of the accountants' report); null if there is none.
- A company without revenue yet, such as a biotech before its first approval, has no breakdown: `by_product` and `by_region` are null and the customer lists are empty. Other income is not revenue.
- If a table shows amounts and percentages side by side, split them correctly. If only percentages are printed, set `values` to nulls.
- `customers.top5` and `top1`: share of total revenue from the five largest customers and from the largest one, one item for each period disclosed. `suppliers` likewise, as a share of total purchases (or cost of sales, as the page says).
- `who`: one sentence on who these customers or suppliers are and what they buy or sell. If one of them is a shareholder, an associate or otherwise related to the company, or the company or its controlling shareholder owns part of it or sits on its board, say so: that comes first (look for "save for" and "save as disclosed" beside "Independent Third Parties", and read the notes under each of these tables). Then take the table that describes the five of the latest period one by one: what they are, what they buy or sell, and what the largest is; the note on a company may stand under the table of the first year in which it appears. Do not fall back on a general sentence about all customers when there is such a table. Describe them; do not use labels such as "Company A", because the industry chapter uses the same letters for other companies. Null if not described.

Format
{"unit": "RMB'000", "currency": "RMB", "periods": ["FY2023", "FY2024", "FY2025", "6M2025", "6M2026"],
 "by_product": {"p": 12, "rows": [{"row": "Smartphones", "name": {{LOC}}, "p": 12, "values": ["1,234", ...], "pct": ["82.5", ...], "sub": true}], "total": {"row": "Total", "p": 12, "values": ["..."]}},
 "by_region": null,
 "customers": {"top5": [{"period": "FY2023", "pct": "12.7%", "p": 17, "q": "..."}], "top1": [...], "who": {{SAID}}},
 "suppliers": {"top5": [...], "top1": [...], "who": null}}

Task: show where revenue comes from.

- `periods`: the columns of the revenue tables, in printed order.
- `by_product`: the breakdown of revenue by product, service or segment. Copy it from one table on one page. If there are several breakdowns, take the one by product or service; by business line or use only when there is none. `row` is the label as printed; `name` is a short label for a chart (at most 10 Chinese characters). `values` are the amounts and `pct` the percentages of total revenue, in the order of `periods`. Mark a line that is part of the line above with `"sub": true`. At most 10 lines. `total` is the total line of the same table.
- `by_region`: the same for the breakdown by geography; null if there is none.
- A company without revenue yet, such as a biotech before its first approval, has no breakdown: `by_product` and `by_region` are null and the customer lists are empty. Other income is not revenue.
- If a table shows amounts and percentages side by side, split them correctly. If only percentages are printed, set `values` to nulls.
- `customers.top5` and `top1`: share of total revenue from the five largest customers and from the largest one, one item for each period disclosed. `suppliers` likewise, as a share of total purchases (or cost of sales, as the page says).
- `who`: one sentence on who these customers or suppliers are and what they buy or sell. If one of them is a shareholder, an associate or otherwise related to the company, say so: that comes first. Describe them; do not use labels such as "Company A", because the industry chapter uses the same letters for other companies. Null if not described.

Format
{"unit": "RMB'000", "currency": "RMB", "periods": ["FY2023", "FY2024", "FY2025", "6M2025", "6M2026"],
 "by_product": {"p": 12, "rows": [{"row": "Smartphones", "name": {{LOC}}, "p": 12, "values": ["1,234", ...], "pct": ["82.5", ...], "sub": true}], "total": {"row": "Total", "p": 12, "values": ["..."]}},
 "by_region": null,
 "customers": {"top5": [{"period": "FY2023", "pct": "12.7%", "p": 17, "q": "..."}], "top1": [...], "who": {{SAID}}},
 "suppliers": {"top5": [...], "top1": [...], "who": null}}

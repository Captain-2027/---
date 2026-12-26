Task: show who this company competes with.

- `size`: the size, past growth and forecast growth of the market for the product that brings in most of its revenue, in one sentence with years: the size as an amount or volume, not only growth rates; null if not given. In charts the text may be scrambled: use a figure only when its label is certain.
- `ranking`: at most 4 competitor tables that include this company, for the product that brings in most of its revenue, latest year, the most relevant market first. When the same market is ranked by two measures (revenue and volume), give both: the difference matters. `title` names the product and the region ("Smartphones, emerging markets"), without the company or the year. `measure` is what the ranking counts (revenue, sales volume). `rows` in printed order, at most 10. `self` is true for this company. `name` as printed. `share` as printed, with %. `who`: how the page describes that company, at most 20 Chinese characters or 12 English words, taken from the notes; null if not described.
- The table may have been laid out side by side with another one; keep the two apart.
- `rivals`: competitors or peers named outside the tables, at most 8. Skip vague mentions ("certain international brands"). Usually empty.

Format
{"size": {{SAID}}, "ranking": [{"title": {{LOC}}, "measure": {{LOC}}, "year": "2025", "p": 80, "rows": [{"rank": "1", "name": "Company A", "self": false, "share": "17.3%", "who": {{LOC}}}]}], "rivals": [{"name": "...", "what": {{LOC}}, "p": 85, "q": "..."}]}

Task: say what this company is and what it is offering.

- `kind`: the kind of company, as you would say it to a colleague: 手机厂商 / "phone maker". At most 10 Chinese characters or 4 English words, no article, no praise. It must follow from `what`.
- `what`: what the company does, in one sentence. At most 30 Chinese characters or 18 English words. Name the actual products, the customers and the market it is built around.
- `model`: how it makes money: who pays, for what, through which channel. If it has no revenue yet, say so first, then what it plans to sell. At most 40 Chinese characters or 25 English words.
- `products`: the main products or services, largest first, at most 6. `name` at most 8 Chinese characters; `what` at most 20 Chinese characters or 12 English words.
- `edge`: at most 4 facts about its competitive position that carry a number: first its rank and share in its main product and main market, then others. Counts of patents, distributors or awards come last. Include the year and the measure ("2025 年按收入计全球第八，份额 1.7%"). If it ranks differently by another measure or within a narrower product (first by volume, third by revenue), say both in the same item.
- `offer`: terms of the offering, each with a quote. `price` is the price or price range as printed ("HK$35.30 to HK$38.80"), `shares` the number of offer shares, `net_proceeds` the estimated net proceeds to the company, `listing_date` the day dealings start, `price_date` the day the price is set, `apply_until` when the application lists close. Give dates without the weekday ("October 12, 2026, 12:00 noon"). Leave out what is not printed.
- `business_since`: the year operations began, if printed.

Format
{"name_en": "...", "kind": {{LOC}}, "what": {{SAID}}, "model": {{SAID}}, "products": [{"name": {{LOC}}, "what": {{LOC}}, "p": 9, "q": "..."}], "edge": [{{SAID}}], "offer": [{"key": "price", "value": "...", "p": 2, "q": "..."}], "business_since": "2013"}

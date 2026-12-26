Task: show where the money goes, who controls the company, and which investors have committed.

- `net`: the estimated net proceeds, with the price assumption.
- `uses`: each main use of proceeds, at most 8. `pct` and `amount` as printed ("40.0%", "HK$1,204.5 million"). If one use takes more than 40% and its parts are printed with their shares of the total, give the parts in its place. `what` at most 20 Chinese characters or 12 English words.
- `control`: who controls the company after the offering, in one sentence with the combined stake (at most 40 Chinese characters or 25 English words). Someone who directs more votes than they own shares: say both figures. If the filing says that there will be no controlling shareholder, say that and give the largest group's stake. Null if the pages do not say.
- `holders`: who controls the company: controlling shareholders and anyone with 5% or more of the total issued shares, at most 6, largest first. One item for each stake: when a person and a holding company report the same shares, give the ultimate holder and name the vehicle in `role`. Skip holders who reach 5% only within one class of shares. `name` as printed. `role`: first who they are (founder and chairman, employee shareholding platform, venture fund), then how they hold; if a person owns only part of the vehicle, give that share. At most 20 Chinese characters or 12 English words. `before` and `after`: share of issued capital before and after the offering, as printed (assuming the over-allotment option is not exercised), from the table of stakes, which lists all holders before and after, with the page and a quote of that line; holders printed there as one group with a sub-total are one item; null if not printed. If the figure is a share of the votes, or includes shares of a spouse or of others acting together, say so in `role`.
- `preipo`: the last investors before the offering: when they invested, their price per share, its discount to the offer price, and how long they may not sell, in one sentence (at most 45 Chinese characters or 28 English words). Null if there were none, or if these pages do not say.
{{INVESTORS}}
- `basis`: the price assumption of the figures used, in a few words, and whether the amounts include brokerage and levies if the notes say so.
- `total`: the total committed by cornerstone investors.
- If the filing has no cornerstone investors, `investors` is empty and `total` is null.

Format
{"net": {{SAID}}, "uses": [{"what": {{LOC}}, "pct": "40.0%", "amount": "HK$...", "p": 272, "q": "..."}], "control": {{SAID}}, "holders": [{"name": "...", "role": {{LOC}}, "before": "46.70%", "after": "...", "p": 214, "q": "..."}], "preipo": {{SAID}},
 "investors": [{"short": "GIC", "name": "GIC Private Limited", "group": null, "amount": "US$17 million", "currency": "USD", "hkd_million": "133.33", "shares": "3,598,600", "pct_offer": "4.15%", "p": 222, "who": {{LOC}}, "who_p": 224, "who_q": "...", "holder": false}],
 "basis": {{LOC}}, "total": {"amount": "HK$1,245.50 million", "currency": "HKD", "p": 218, "q": "..."}}

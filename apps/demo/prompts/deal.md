Task: show where the money goes, who controls the company, and which investors have committed.

- `net`: the estimated net proceeds, with the price assumption.
- `uses`: each main use of proceeds, at most 8. `pct` and `amount` as printed ("40.0%", "HK$1,204.5 million"). `what` at most 20 Chinese characters or 12 English words.
- `control`: who controls the company after the offering, in one sentence with the combined stake (at most 40 Chinese characters or 25 English words). If the filing says that there will be no controlling shareholder, say that and give the largest group's stake. Null if the pages do not say.
- `holders`: who controls the company: controlling shareholders and anyone with 5% or more of the total issued shares, at most 6, largest first. One item for each stake: when a person and a holding company report the same shares, give the ultimate holder and name the vehicle in `role`. Skip holders who reach 5% only within one class of shares. `name` as printed. `role`: who they are and how they hold, at most 20 Chinese characters or 12 English words. `before` and `after`: share of issued capital before and after the offering, as printed (assuming the over-allotment option is not exercised); null if not printed.
- `investors`: every cornerstone investor, one item for each entity that signs or subscribes. If the table shows a group with the entities below it (for example "E Fund" with "E Fund Management" and "E Fund HK"), list the entities, not the group line, and put the group's printed name in `group`.
  - `short`: the name used in the table. `name`: the full legal name, from the description that follows the table, of the entity that signs the agreement or subscribes, not of its manager or parent.
  - `amount`: the subscription amount as printed, with its unit ("US$17 million", "30.0" with a table heading "USD in millions" becomes "US$30.0 million"). `currency`: USD, HKD or RMB, of the amount committed. `hkd_million`: the amount in HK$ million if printed, digits only; null if not.
  - `shares` and `pct_offer`: number of offer shares and share of the offer shares, over-allotment not exercised. If tables for several prices are given, use the mid-point price; if there is only one table, use that.
  - `p`: the page of the table line used.
  - `who`: who they are and who stands behind them, at most 40 Chinese characters or 25 English words. `who_p` and `who_q`: page and quote for that.
- `basis`: the price assumption of the figures used, in a few words.
- `total`: the total committed by cornerstone investors.
- If the filing has no cornerstone investors, `investors` is empty and `total` is null.

Format
{"net": {{SAID}}, "uses": [{"what": {{LOC}}, "pct": "40.0%", "amount": "HK$...", "p": 272, "q": "..."}], "control": {{SAID}}, "holders": [{"name": "...", "role": {{LOC}}, "before": "46.70%", "after": "...", "p": 214, "q": "..."}],
 "investors": [{"short": "GIC", "name": "GIC Private Limited", "group": null, "amount": "US$17 million", "currency": "USD", "hkd_million": "133.33", "shares": "3,598,600", "pct_offer": "4.15%", "p": 222, "who": {{LOC}}, "who_p": 224, "who_q": "..."}],
 "basis": {{LOC}}, "total": {"amount": "HK$1,245.50 million", "currency": "HKD", "p": 218, "q": "..."}}

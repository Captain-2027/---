Task: pick what could hurt this company most, for a reader who will not read the risk chapter.

- `top`: the 6 risks that matter most for this company. Choose the specific over the generic: dependence on named inputs, customers, countries, patents or licences; losses and cash use; disputes; price falls. Skip what any issuer would write (general economy, force majeure, share price volatility). Order by importance.
  - `title`: at most 12 Chinese characters or 7 English words.
  - `why`: the fact that makes it real here, with a figure where the page gives one, and the condition that limits it if there is one ("turns into equity on listing"). If the business or financial pages show that it has already happened, use that fact and that page, not the general warning: how many cases are pending and for how much, how much was sold there, when it began. Say whether it is still going on, and if it has eased since, say that too. At most 40 Chinese characters or 25 English words. Name the places: "sanctioned regions" alone says nothing. Turnover days and ratios of a half year are not comparable with those of a full year, so never use the two as proof of a trend.
  - `kind`: one of competition, customers, suppliers, demand, price, margin, loss, cash, technology, regulation, trade, legal, governance, currency, other.
- `related`: `continuing` is true if the pages describe continuing connected transactions after listing. `items`: at most 4, largest amount first, each saying with whom, how that party is connected, for what, and the annual caps for all years printed (or the amount). When there is no connected-transactions page among the pages, `continuing` is false and `items` is empty.
- `recent`: at most 3 facts about developments after the last accounting date (recent trading, expected losses, a material adverse change), with figures and the reason the page gives. The standard sentence that there has been no material adverse change is not a fact worth listing. Empty if none.

Format
{"top": [{"title": {{LOC}}, "why": {{LOC}}, "kind": "suppliers", "p": 43, "q": "..."}], "related": {"continuing": true, "items": [{{SAID}}]}, "recent": [{{SAID}}]}

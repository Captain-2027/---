Task: pick what could hurt this company most, for a reader who will not read the risk chapter.

- `top`: the 6 risks that matter most for this company. Choose the specific over the generic: dependence on named inputs, customers, countries, patents or licences; losses and cash use; disputes; price falls. Skip what any issuer would write (general economy, force majeure, share price volatility). Order by importance.
  - `title`: at most 12 Chinese characters or 7 English words.
  - `why`: the fact that makes it real here, with a figure where the page gives one. At most 40 Chinese characters or 25 English words.
  - `kind`: one of competition, customers, suppliers, demand, price, margin, loss, cash, technology, regulation, trade, legal, governance, currency, other.
- `related`: `continuing` is true if the pages describe continuing connected transactions after listing. `items`: at most 4, largest amount first, each saying with whom, for what, and the annual cap for the latest year (or the amount) if printed. When there is no connected-transactions page among the pages, `continuing` is false and `items` is empty.
- `recent`: at most 3 facts about developments after the last accounting date (recent trading, a material adverse change, expected losses). Empty if none.

Format
{"top": [{"title": {{LOC}}, "why": {{LOC}}, "kind": "suppliers", "p": 43, "q": "..."}], "related": {"continuing": true, "items": [{{SAID}}]}, "recent": [{{SAID}}]}

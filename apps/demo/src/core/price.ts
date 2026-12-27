/** Cost of one analysis at the list prices of Claude Sonnet 5.6, in US dollars. An estimate: shown before anything is sent. */
export const PRICE = { input: 2, output: 10 }; // per million tokens
/** English filings with many tables run at about 3.5 characters a token; the six replies, in both languages, come to about 15,000 tokens. */
export const cost = (chars: number) => ((chars / 3.5) * PRICE.input + 15_000 * PRICE.output) / 1e6;

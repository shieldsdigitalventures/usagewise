// What a million tokens costs in the API, in dollars: new text, text read again from the cache, text the model writes.
// Read on 2026-12-25 from platform.claude.com/docs/en/about-claude/pricing and developers.openai.com/api/docs/pricing.
// Saving text in the cache costs 1.25 times new text for five minutes and twice for an hour, on every Claude model.
// The latest model of each kind comes first; a model that is not here yet is counted like it.
// Haiku 5.5 costs five times as much in a request that reads more than 100,000 tokens.
// shortcut: OpenAI's rates for very long requests and all fast modes are left out; add them when they are common.
const PRICES = [
  ['opus-5-6', 4, 0.2, 20],
  ['opus-5-5', 4, 0.2, 20],
  ['opus-5', 5, 0.5, 25],
  ['opus-4-8', 5, 0.5, 25],
  ['opus-4-7', 5, 0.5, 25],
  ['opus-4-6', 5, 0.5, 25],
  ['opus-4-5', 5, 0.5, 25],
  ['opus-4-1', 15, 1.5, 75],
  ['opus-4', 15, 1.5, 75],
  ['fable-5-2', 8, 0.2, 40],
  ['fable-5-1', 10, 0.25, 50],
  ['fable-5', 10, 1, 50],
  ['mythos-5-2', 8, 0.2, 40],
  ['mythos-5-1', 10, 0.25, 50],
  ['mythos-5', 10, 1, 50],
  ['sonnet-5-6', 2, 0.1, 10],
  ['sonnet-5-5', 2, 0.1, 10],
  ['sonnet-5', 2, 0.2, 10],
  ['sonnet-4-6', 3, 0.3, 15],
  ['sonnet-4-5', 3, 0.3, 15],
  ['sonnet-4', 3, 0.3, 15],
  ['haiku-5-5', 0.1, 0.01, 0.5],
  ['haiku-4-5', 1, 0.1, 5],
  ['gpt-6-2-sol', 2, 0.1, 10],
  ['gpt-6-1-sol', 2, 0.1, 10],
  ['gpt-6-sol', 2, 0.2, 10],
  ['gpt-5-6-sol', 5, 0.5, 30],
  ['gpt-6-3-astra', 8, 0.4, 40],
  ['gpt-6-2-astra', 8, 0.4, 40],
  ['gpt-6-astra', 10, 1, 50],
  ['gpt-6-1-terra', 1, 0.05, 5],
  ['gpt-5-6-terra', 2, 0.2, 12],
  ['gpt-6-luna', 0.1, 0.01, 0.5],
  ['gpt-5-6-luna', 0.2, 0.02, 1.2],
  ['gpt-5-5', 5, 0.5, 30],
  ['gpt-5-4-mini', 0.75, 0.075, 4.5],
  ['gpt-5-4-nano', 0.2, 0.02, 1.25],
  ['gpt-5-4', 2.5, 0.25, 15],
  ['gpt-5-2', 1.75, 0.175, 14],
  ['gpt-5-1', 1.25, 0.125, 10]
].map(([name, fresh, read, written]) => ({
  name,
  kind: name.split('-').find((word) => /^[a-z]{4,}$/.test(word)) ?? 'gpt',
  exact: new RegExp(`${name}(?!-?\\d{1,2}(?!\\d))`), // "opus-5" is not "opus-5-7", but it is "opus-5-20260301"
  // Behind the name only a date or a version of the same model. "gpt-5-1-codex-mini" may cost something else.
  same: new RegExp(`${name}(?:$|\\[|@|:|-v\\d|-latest|-?\\d{8}|-\\d{4}-\\d\\d)`),
  price: { fresh, read, written }
}))

/**
 * The price of a model, by the name in the logs, for a request that reads `size` tokens. `like` names the model it is counted as
 * when its own is not known.
 */
export function priceOf(model, size = 0) {
  const name = String(model).toLowerCase().replaceAll('.', '-')
  const own = PRICES.find(({ exact }) => exact.test(name))
  if (own) {
    const times = own.name === 'haiku-5-5' && size > 100_000 ? 5 : 1
    const price = Object.fromEntries(Object.entries(own.price).map(([kind, dollars]) => [kind, dollars * times]))
    return own.same.test(name) ? price : { ...price, like: own.name }
  }
  const like =
    PRICES.find(({ kind }) => kind !== 'gpt' && name.includes(kind)) ??
    PRICES.find(({ kind }) => name.includes(kind)) ??
    PRICES[0]
  return { ...like.price, like: like.name }
}

/** The money of a load, shared by its tab in the order and the report on loads. */

/** Currencies offered first: those the loads are paid in. A load may hold others. */
export const CURRENCIES = ['USD', 'UZS', 'RUB', 'KZT', 'KGS', 'TJS', 'TMT', 'EUR', 'CNY'];
export const COST_KINDS = ['carrier', 'customs', 'border', 'fuel', 'insurance', 'storage', 'other'];
export const PAYMENT_METHODS = ['cash', 'bank', 'card', 'other'];

/** The dearest first. A rate is written as people say it: 1 USD = 12 650 UZS, not 1 UZS = 0.00008 USD. */
const BY_WORTH = ['EUR', 'USD', 'TMT', 'CNY', 'TJS', 'KGS', 'RUB', 'KZT', 'UZS'];

/** The two currencies of a rate, the dearer one first. */
export function ratePair(a, b) {
    const worth = (code) => (BY_WORTH.includes(code) ? BY_WORTH.indexOf(code) : BY_WORTH.length);
    return worth(b) < worth(a) ? { of: b, to: a } : { of: a, to: b };
}

/** "12 650,5" as a number; null for anything that is not a rate. */
export function parseRate(text) {
    const rate = Number(
        String(text ?? '')
            .replace(/[\s\u00a0\u202f]/g, '')
            .replace(',', '.')
    );
    return Number.isFinite(rate) && rate > 0 ? rate : null;
}

const isPair = (rate, a, b) => (rate.of === a && rate.to === b) || (rate.of === b && rate.to === a);

/**
 * The rates a load needs to be counted in `base`: one for each other currency it has. Each is the
 * load's own, else the one last used on another load (`isSuggested`), else empty.
 */
export function rateRows(load, base, priceCurrency) {
    const used = [priceCurrency, ...load.costs.map(({ currency }) => currency), ...load.invoices.map(({ currency }) => currency)];
    const foreign = [...new Set(used)].filter((code) => code && code !== base);

    return foreign.map((code) => {
        const own = load.rates.find((rate) => isPair(rate, code, base));
        const known = own ?? (load.suggested_rates ?? []).find((rate) => isPair(rate, code, base));
        const pair = known ? { of: known.of, to: known.to } : ratePair(code, base);
        return { ...pair, key: `${pair.of}/${pair.to}`, rate: known ? String(known.rate) : '', isSuggested: Boolean(known && !own) };
    });
}

/** `codes` with those a load already has, so a select always holds its own value. */
export function currencyOptions(...held) {
    return [...new Set([...CURRENCIES, ...held.filter(Boolean)])];
}

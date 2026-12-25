import { module, test } from 'qunit';
import { currencyOptions, parseRate, ratePair, rateRows } from '@fleetbase/ledger-engine/utils/load-finance';

const load = (more = {}) => ({ rates: [], suggested_rates: [], costs: [], invoices: [], ...more });

module('Unit | Utility | load-finance', function () {
    test('a rate is written with the dearer currency first', function (assert) {
        assert.deepEqual(ratePair('UZS', 'USD'), { of: 'USD', to: 'UZS' });
        assert.deepEqual(ratePair('USD', 'RUB'), { of: 'USD', to: 'RUB' });
        assert.deepEqual(ratePair('RUB', 'UZS'), { of: 'RUB', to: 'UZS' });
        assert.deepEqual(ratePair('JPY', 'USD'), { of: 'USD', to: 'JPY' }, 'one it does not know comes second');
    });

    test('a rate may be typed with spaces and a comma', function (assert) {
        assert.strictEqual(parseRate('12 650,5'), 12650.5);
        assert.strictEqual(parseRate('90'), 90);
        ['', null, '0', '-3', 'abc', '1,2,3'].forEach((bad) => assert.strictEqual(parseRate(bad), null, `${bad}`));
    });

    test('it asks for one rate per other currency: its own, else the last one used, else none', function (assert) {
        const rows = rateRows(
            load({
                costs: [{ currency: 'UZS' }, { currency: 'UZS' }, { currency: 'RUB' }, { currency: 'USD' }],
                invoices: [{ currency: 'KZT' }],
                rates: [{ of: 'USD', to: 'UZS', rate: 12650 }],
                suggested_rates: [{ of: 'USD', to: 'RUB', rate: 90 }],
            }),
            'USD',
            'USD'
        );
        assert.deepEqual(rows, [
            { of: 'USD', to: 'UZS', key: 'USD/UZS', rate: '12650', isSuggested: false },
            { of: 'USD', to: 'RUB', key: 'USD/RUB', rate: '90', isSuggested: true },
            { of: 'USD', to: 'KZT', key: 'USD/KZT', rate: '', isSuggested: false },
        ]);
        assert.deepEqual(rateRows(load(), 'USD', 'USD'), [], 'none for one currency');
    });

    test('a select offers the currency a load already has', function (assert) {
        assert.true(currencyOptions('GBP', null).includes('GBP'));
        assert.strictEqual(currencyOptions('USD').filter((code) => code === 'USD').length, 1);
    });
});

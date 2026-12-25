import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, fillIn, findAll, triggerEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';

const LOAD = {
    currency: 'USD',
    price: 300000,
    price_currency: 'USD',
    rates: [{ of: 'USD', to: 'UZS', rate: 12650 }],
    missing_rates: [],
    suggested_rates: [],
    notes: null,
    invoices: [],
    costs: [
        {
            id: 'c1',
            kind: 'carrier',
            payee: 'Karimov',
            description: null,
            amount: 2530000000,
            currency: 'UZS',
            paid: 0,
            due: 2530000000,
            due_on: '2020-01-01',
            is_overdue: true,
            payments: [],
        },
    ],
    order: { carrier: 'Karimov' },
    totals: { price: 300000, cost: 200000, profit: 100000, margin: 33.3, billed: 0, received: 0, paid_out: 0, owed_to_us: 300000, owed_by_us: 200000 },
    can_update: true,
};

/** What AutoNumeric announces when somebody types an amount. */
const typeAmount = (selector, amount) => triggerEvent(selector, 'autoNumeric:rawValueModified', { detail: { newRawValue: amount } });

module('Integration | Component | load-finance', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        const test = this;
        this.owner.lookup('service:intl');
        this.sent = [];
        this.load = LOAD;
        this.order = { id: 'order-1' };
        const answer = (method) =>
            async function (url, data) {
                if (method !== 'get') {
                    test.sent.push([method, url, data]);
                }
                if (test.fails) {
                    throw new Error('no');
                }
                return { load: test.load };
            };
        this.owner.register(
            'service:fetch',
            class extends Service {
                get = answer('get');
                put = answer('put');
                post = answer('post');
                delete = answer('delete');
            }
        );
        this.owner.register(
            'service:modals-manager',
            class extends Service {
                confirm({ confirm }) {
                    return confirm({ startLoading() {}, done() {} });
                }
            }
        );
    });

    test('it shows what is left of a load, and saves a new rate', async function (assert) {
        await render(hbs`<LoadFinance @resource={{this.order}} />`);
        assert.dom('[data-test-load-profit] dd').includesText('1,000.00').includesText('33.3%');
        assert.dom('[data-test-load-save]').isDisabled('nothing to save yet');

        await fillIn('[data-test-load-rate="USD/UZS"] input', 'x');
        assert.dom('[data-test-load-rate] [role="alert"]').exists();
        assert.dom('[data-test-load-save]').isDisabled();

        await fillIn('[data-test-load-rate="USD/UZS"] input', '12 700,5');
        await click('[data-test-load-save]');
        assert.deepEqual(this.sent, [['put', 'loads/order-1', { price: 300000, price_currency: 'USD', currency: 'USD', notes: '', rates: [{ of: 'USD', to: 'UZS', rate: 12700.5 }] }]]);
    });

    test('a profit without a rate is unknown, and the last rate used is offered to save', async function (assert) {
        this.load = { ...LOAD, rates: [], missing_rates: ['UZS'], suggested_rates: [{ of: 'USD', to: 'UZS', rate: 12600 }], totals: { ...LOAD.totals, cost: null, profit: null, margin: null } };
        await render(hbs`<LoadFinance @resource={{this.order}} />`);
        assert.dom('[data-test-load-profit] dd').hasText('—');
        assert.dom('[data-test-missing-rates]').includesText('UZS');
        assert.dom('[data-test-load-rate="USD/UZS"] input').hasValue('12600');
        await click('[data-test-load-save]');
        assert.deepEqual(this.sent[0][2].rates, [{ of: 'USD', to: 'UZS', rate: 12600 }]);
    });

    test('a cost is added, and a carrier paid no more than is due', async function (assert) {
        await render(hbs`<LoadFinance @resource={{this.order}} />`);
        await click('[data-test-load-add-cost]');
        assert.dom('[data-test-load-cost-kind]').hasValue('customs', 'the carrier is there already');
        assert.dom('[data-test-load-cost-save]').isDisabled('an amount is needed');
        await fillIn('[data-test-load-cost-currency]', 'RUB');
        await typeAmount('[data-test-load-cost-amount]', '500');
        await click('[data-test-load-cost-save]');
        assert.deepEqual(this.sent.pop(), ['post', 'loads/order-1/costs', { kind: 'customs', payee: null, description: null, amount: 50000, currency: 'RUB', due_on: null }]);
        assert.dom('[data-test-load-cost-form]').doesNotExist();

        await click('[data-test-load-pay]');
        await typeAmount('[data-test-load-payment-amount]', '99000000');
        assert.dom('[data-test-load-payment-save]').isDisabled();
        await typeAmount('[data-test-load-payment-amount]', '1000');
        await click('[data-test-load-payment-save]');
        const [method, url, data] = this.sent.pop();
        assert.deepEqual([method, url, data.amount, data.method], ['post', 'loads/order-1/costs/c1/payments', 100000, 'cash']);

        await click('[data-test-load-remove-cost]');
        assert.deepEqual(this.sent.pop().slice(0, 2), ['delete', 'loads/order-1/costs/c1']);
    });

    test('an invoice is made once the price is saved', async function (assert) {
        await render(hbs`<LoadFinance @resource={{this.order}} />`);
        await typeAmount('[data-test-load-price-amount]', '3500');
        assert.dom('[data-test-load-create-invoice]').isDisabled();
        await typeAmount('[data-test-load-price-amount]', '3000');
        this.load = { ...LOAD, invoices: [{ id: 'i1', number: 'INV-1', currency: 'USD', billed: 300000, paid: 0, due: 300000 }] };
        await click('[data-test-load-create-invoice]');
        assert.deepEqual(this.sent.pop().slice(0, 2), ['post', 'loads/order-1/invoice']);
        assert.dom('[data-test-load-invoice="INV-1"]').exists();
        assert.dom('[data-test-load-create-invoice]').doesNotExist();
    });

    test('who may only look changes nothing, and a failure can be tried again', async function (assert) {
        this.load = { ...LOAD, can_update: false };
        await render(hbs`<LoadFinance @resource={{this.order}} />`);
        assert.dom('[data-test-load-save]').doesNotExist();
        assert.dom('[data-test-load-add-cost]').doesNotExist();
        assert.dom('[data-test-load-price-amount]').isDisabled();
        assert.strictEqual(findAll('.ledger-load-actions').length, 0);

        this.fails = true;
        this.set('order', { id: 'order-2' });
        await new Promise((resolve) => setTimeout(resolve));
        assert.dom('[data-test-load-error]').exists();
        this.fails = false;
        await click('[data-test-load-error] button');
        assert.dom('[data-test-load-totals]').exists();
    });
});

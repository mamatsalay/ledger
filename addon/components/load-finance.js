import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';
import { isoDay } from '../utils/statement-period';
import { COST_KINDS, PAYMENT_METHODS, currencyOptions, parseRate, rateRows } from '../utils/load-finance';

const API = { namespace: 'ledger/int/v1' };

/**
 * `LoadFinance`: the Money tab Ledger adds to a Fleet-Ops order. What the customer pays, what the
 * carrier and others are paid, the rates agreed for this load, and what is left of it.
 *
 * Rendered inside the Fleet-Ops engine, so it uses only services the host shares.
 *
 * @arg order (or resource) The order
 */
export default class LoadFinanceComponent extends Component {
    @service fetch;
    @service hostRouter;
    @service intl;
    @service modalsManager;
    @service notifications;

    @tracked load = null;
    @tracked failed = false;
    /** The price form as typed: `{ price, price_currency, currency, notes }`. */
    @tracked form = null;
    /** Rates as typed, by pair ("USD/UZS"). */
    @tracked typedRates = {};
    /** The open cost form, and the open payment form. */
    @tracked cost = null;
    @tracked payment = null;
    /**
     * What the amount fields start from. They are not written back as somebody types: a field that
     * reads its own echo sets itself in the middle of a render.
     */
    @tracked startPrice = 0;
    @tracked startCost = 0;
    @tracked startPayment = 0;

    constructor() {
        super(...arguments);
        this.read.perform();
    }

    get order() {
        return this.args.order ?? this.args.resource;
    }

    get canUpdate() {
        return Boolean(this.load?.can_update);
    }

    get isBusy() {
        return this.change.isRunning;
    }

    get kinds() {
        return COST_KINDS;
    }

    get methods() {
        return PAYMENT_METHODS;
    }

    get currencies() {
        return currencyOptions(this.load?.currency, this.load?.price_currency, this.cost?.currency);
    }

    get rates() {
        return rateRows(this.load, this.form.currency, this.form.price_currency).map((row) => {
            const rate = this.typedRates[row.key] ?? row.rate;
            return { ...row, rate, isBad: rate !== '' && parseRate(rate) === null };
        });
    }

    get isDirty() {
        const { load, form } = this;
        return (
            (form.price || null) !== (load.price || null) ||
            form.price_currency !== load.price_currency ||
            form.currency !== load.currency ||
            (form.notes || '') !== (load.notes || '') ||
            this.rates.some((row) => row.isSuggested || (this.typedRates[row.key] ?? row.rate) !== this.savedRate(row))
        );
    }

    savedRate(row) {
        const saved = this.load.rates.find((rate) => rate.of === row.of && rate.to === row.to);
        return saved ? String(saved.rate) : '';
    }

    get canSave() {
        return this.isDirty && !this.isBusy && !this.rates.some(({ isBad }) => isBad);
    }

    get missingRates() {
        return this.load.missing_rates.join(', ');
    }

    get isLoss() {
        return this.load.totals.profit < 0;
    }

    get canInvoice() {
        return this.canUpdate && this.load.price > 0 && !this.load.invoices.length;
    }

    get costs() {
        return this.load.costs.map((cost) => ({ ...cost, isPaying: this.payment?.cost === cost.id }));
    }

    get costProblem() {
        const { cost } = this;
        return cost.paid > 0 && cost.amount < cost.paid ? this.intl.t('load-finance.less-than-paid') : null;
    }

    get canSaveCost() {
        return this.cost.amount > 0 && !this.costProblem && !this.isBusy;
    }

    get paymentProblem() {
        return this.payment.amount > this.payment.due ? this.intl.t('load-finance.more-than-due') : null;
    }

    get canPay() {
        return this.payment.amount > 0 && !this.paymentProblem && !this.isBusy;
    }

    @task({ restartable: true }) *read() {
        this.failed = false;
        this.load = null;
        this.cost = null;
        this.payment = null;
        try {
            const { load } = yield this.fetch.get(`loads/${this.order.id}`, {}, API);
            this.reset(load);
        } catch {
            this.failed = true;
        }
    }

    /** Sends a change; the answer is the load as it is afterwards. */
    @task({ drop: true }) *change(method, path, data) {
        const url = `loads/${this.order.id}${path}`;
        try {
            const { load } = yield method === 'delete' ? this.fetch.delete(url, {}, API) : this.fetch[method](url, data, API);
            this.load = load;
            return true;
        } catch (error) {
            this.notifications.serverError(error);
            return false;
        }
    }

    reset(load) {
        this.load = load;
        this.form = { price: load.price, price_currency: load.price_currency, currency: load.currency, notes: load.notes ?? '' };
        this.startPrice = load.price ?? 0;
        this.typedRates = {};
    }

    @action reload() {
        this.read.perform();
    }

    @action setPrice(price) {
        this.form = { ...this.form, price };
    }

    @action setField(name, { target }) {
        this.form = { ...this.form, [name]: target.value };
    }

    @action setRate(row, { target }) {
        this.typedRates = { ...this.typedRates, [row.key]: target.value };
    }

    @action async save(event) {
        event.preventDefault();
        if (!this.canSave) {
            return;
        }
        const { price, price_currency, currency, notes } = this.form;
        const rows = this.rates;
        const isRow = (rate) => rows.some((row) => row.of === rate.of && row.to === rate.to);
        const rates = [
            // rates of a currency the load no longer has stay: it may come back
            ...this.load.rates.filter((rate) => !isRow(rate)),
            ...rows.filter(({ rate }) => parseRate(rate)).map(({ of, to, rate }) => ({ of, to, rate: parseRate(rate) })),
        ];
        if (await this.change.perform('put', '', { price: price || null, price_currency, currency, notes, rates })) {
            this.reset(this.load);
            this.notifications.success(this.intl.t('load-finance.saved'));
        }
    }

    @action invoice() {
        return this.change.perform('post', '/invoice', {});
    }

    @action openInvoice(invoice) {
        this.hostRouter.transitionTo('console.ledger.billing.invoices.index.details', invoice.id);
    }

    @action addCost() {
        this.payment = null;
        this.startCost = 0;
        const hasCarrier = this.load.costs.some(({ kind }) => kind === 'carrier');
        this.cost = {
            kind: hasCarrier ? 'customs' : 'carrier',
            payee: hasCarrier ? '' : (this.load.order.carrier ?? ''),
            description: '',
            amount: 0,
            currency: this.form.price_currency,
            due_on: '',
            paid: 0,
        };
    }

    @action editCost(cost) {
        this.payment = null;
        this.startCost = cost.amount;
        this.cost = { ...cost, payee: cost.payee ?? '', description: cost.description ?? '', due_on: cost.due_on ?? '' };
    }

    @action closeCost() {
        this.cost = null;
    }

    @action setCostAmount(amount) {
        this.cost = { ...this.cost, amount };
    }

    @action setCostField(name, { target }) {
        this.cost = { ...this.cost, [name]: target.value };
    }

    @action async saveCost(event) {
        event.preventDefault();
        if (!this.canSaveCost) {
            return;
        }
        const { id, kind, payee, description, amount, currency, due_on } = this.cost;
        const data = { kind, payee: payee || null, description: description || null, amount, currency, due_on: due_on || null };
        if (await this.change.perform(id ? 'put' : 'post', id ? `/costs/${id}` : '/costs', data)) {
            this.cost = null;
        }
    }

    @action removeCost(cost) {
        this.confirmRemoval(this.intl.t('load-finance.remove-cost'), `/costs/${cost.id}`);
    }

    @action pay(cost) {
        this.cost = null;
        this.startPayment = cost.due;
        this.payment = { cost: cost.id, amount: cost.due, due: cost.due, currency: cost.currency, paid_on: isoDay(new Date()), method: 'cash', reference: '' };
    }

    @action closePayment() {
        this.payment = null;
    }

    @action setPaymentAmount(amount) {
        this.payment = { ...this.payment, amount };
    }

    @action setPaymentField(name, { target }) {
        this.payment = { ...this.payment, [name]: target.value };
    }

    @action async savePayment(event) {
        event.preventDefault();
        if (!this.canPay) {
            return;
        }
        const { cost, amount, paid_on, method, reference } = this.payment;
        if (await this.change.perform('post', `/costs/${cost}/payments`, { amount, paid_on: paid_on || null, method, reference: reference || null })) {
            this.payment = null;
        }
    }

    @action removePayment(cost, payment) {
        this.confirmRemoval(this.intl.t('load-finance.remove-payment'), `/costs/${cost.id}/payments/${payment.id}`);
    }

    confirmRemoval(title, path) {
        this.modalsManager.confirm({
            title,
            body: this.intl.t('load-finance.cannot-undo'),
            acceptButtonText: this.intl.t('load-finance.remove'),
            acceptButtonScheme: 'danger',
            confirm: async (modal) => {
                modal.startLoading();
                await this.change.perform('delete', path);
                modal.done();
            },
        });
    }
}

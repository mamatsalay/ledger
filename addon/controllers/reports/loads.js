import Controller from '@ember/controller';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { task } from 'ember-concurrency';

const FILTERS = {
    all: () => true,
    'owed-to-us': (load) => load.owed_to_us > 0,
    'owed-by-us': (load) => load.owed_by_us > 0,
    overdue: (load) => load.is_overdue,
    incomplete: (load) => load.profit === null,
};

/** Reports › Loads: what every load made in a period earned, and who still owes whom. */
export default class ReportsLoadsController extends Controller {
    @service fetch;
    @service hostRouter;

    @tracked data = null;
    @tracked failed = false;
    @tracked preset = null;
    @tracked range = null;
    @tracked filter = 'all';

    get filters() {
        const loads = this.data?.loads ?? [];
        return Object.keys(FILTERS).map((id) => ({ id, isActive: id === this.filter, count: loads.filter(FILTERS[id]).length }));
    }

    get rows() {
        return (this.data?.loads ?? []).filter(FILTERS[this.filter]).map((load) => ({ ...load, isLoss: load.profit < 0, missing: load.missing_rates.join(', ') }));
    }

    @action choosePeriod(preset, range) {
        this.preset = preset;
        this.range = range;
        this.reload();
    }

    @action show(filter) {
        this.filter = filter;
    }

    @action reload() {
        this.loadReport.perform();
    }

    @action open(load) {
        this.hostRouter.transitionTo('console.fleet-ops.operations.orders.index.details.virtual', load.public_id, 'money');
    }

    @task({ restartable: true }) *loadReport() {
        this.failed = false;
        try {
            this.data = yield this.fetch.get('loads', { ...this.range }, { namespace: 'ledger/int/v1' });
        } catch {
            this.data = null;
            this.failed = true;
        }
    }
}

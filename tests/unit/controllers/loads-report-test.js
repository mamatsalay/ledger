import { module, test } from 'qunit';
import { setupTest } from 'dummy/tests/helpers';
import Service from '@ember/service';
import ReportsLoadsController from '@fleetbase/ledger-engine/controllers/reports/loads';

const LOADS = [
    { id: '1', label: 'A', profit: 100, owed_to_us: 5, owed_by_us: 0, is_overdue: false, missing_rates: [] },
    { id: '2', label: 'B', profit: -5, owed_to_us: 0, owed_by_us: 7, is_overdue: true, missing_rates: [] },
    { id: '3', label: 'C', profit: null, owed_to_us: null, owed_by_us: null, is_overdue: false, missing_rates: ['UZS', 'RUB'] },
];

module('Unit | Controller | reports/loads', function (hooks) {
    setupTest(hooks);

    test('it reads a period and filters what came', async function (assert) {
        this.owner.register('service:hostRouter', class extends Service {});
        this.owner.register('controller:reports/loads', ReportsLoadsController);
        const controller = this.owner.lookup('controller:reports/loads');
        const asked = [];
        controller.fetch = {
            async get(url, params) {
                asked.push([url, params]);
                return { loads: LOADS };
            },
        };
        controller.choosePeriod('custom', { start: '2026-12-01', end: '2026-12-31' });
        await controller.loadReport.last;

        assert.deepEqual(asked, [['loads', { start: '2026-12-01', end: '2026-12-31' }]]);
        assert.deepEqual(
            controller.filters.map(({ id, count }) => [id, count]),
            [
                ['all', 3],
                ['owed-to-us', 1],
                ['owed-by-us', 1],
                ['overdue', 1],
                ['incomplete', 1],
            ]
        );
        controller.show('incomplete');
        assert.deepEqual(
            controller.rows.map(({ label, missing }) => [label, missing]),
            [['C', 'UZS, RUB']]
        );

        controller.fetch = { get: () => Promise.reject(new Error('no')) };
        controller.reload();
        await controller.loadReport.last;
        assert.true(controller.failed);
        assert.deepEqual(controller.rows, []);
    });
});

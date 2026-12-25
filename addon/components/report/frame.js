import Component from '@glimmer/component';
import translate from '@fleetbase/ember-ui/utils/translate';

/** The statements and books one report window moves between (H6). */
export const REPORT_TABS = [
    {
        route: 'reports.loads',
        get label() {
            return translate('ledger-js.loads', 'Loads');
        },
    },
    {
        route: 'reports.income-statement',
        get label() {
            return translate('ledger-js.profit-loss', 'Profit & loss');
        },
    },
    {
        route: 'reports.balance-sheet',
        get label() {
            return translate('ledger-js.balance-sheet', 'Balance sheet');
        },
    },
    {
        route: 'reports.cash-flow',
        get label() {
            return translate('ledger-js.cash-flow', 'Cash flow');
        },
    },
    {
        route: 'reports.trial-balance',
        get label() {
            return translate('ledger-js.trial-balance', 'Trial balance');
        },
    },
    {
        route: 'reports.ar-aging',
        get label() {
            return translate('ledger-js.ar-aging', 'AR aging');
        },
    },
    {
        route: 'reports.wallet-summary',
        get label() {
            return translate('ledger-js.wallets', 'Wallets');
        },
    },
    {
        route: 'accounting.general-ledger',
        get label() {
            return translate('ledger-js.general-ledger', 'General ledger');
        },
    },
];

/**
 * `Report::Frame` — the report window on the canvas (H6): the report tabs,
 * the report's own controls (`<:controls>`, its period) and its currency in a
 * 56px header, the report below. It claims a window, so every report opens in
 * the same frame and its tabs move between them in place.
 */
export default class ReportFrameComponent extends Component {
    tabs = REPORT_TABS;
}

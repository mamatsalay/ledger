import translate from '@fleetbase/ember-ui/utils/translate';
/**
 * register-template-resources
 *
 * Registers Ledger model classes as queryable resource types in the
 * TemplateBuilder query form. This runs once per application instance,
 * making Invoice, Transaction, Account, and Wallet available as data
 * sources when building invoice templates.
 */
export function initialize(appInstance) {
    const templateBuilder = appInstance.lookup('service:template-builder');
    if (!templateBuilder) {
        return;
    }
    templateBuilder.registerResourceTypes([
        {
            label: translate('ledger-js.invoice', 'Invoice'),
            value: 'Fleetbase\\Ledger\\Models\\Invoice',
            icon: 'file-invoice-dollar',
        },
        {
            label: translate('ledger-js.transaction', 'Transaction'),
            value: 'Fleetbase\\Ledger\\Models\\Transaction',
            icon: 'money-bill-transfer',
        },
        {
            label: translate('ledger-js.account', 'Account'),
            value: 'Fleetbase\\Ledger\\Models\\Account',
            icon: 'building-columns',
        },
        {
            label: translate('ledger-js.wallet', 'Wallet'),
            value: 'Fleetbase\\Ledger\\Models\\Wallet',
            icon: 'wallet',
        },
    ]);
}

export default { initialize };

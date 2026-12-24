import Controller from '@ember/controller';
import translate from '@fleetbase/ember-ui/utils/translate';

export default class BillingTransactionsIndexDetailsController extends Controller {
    get tabs() {
        return [{ label: translate('ledger-js.details', 'Details'), route: 'console.ledger.billing.transactions.index.details.index' }];
    }

    get actionButtons() {
        return [];
    }
}

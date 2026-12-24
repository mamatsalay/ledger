import Controller from '@ember/controller';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { registeredTabs } from '../../../../utils/extension-registry';
import translate from '@fleetbase/ember-ui/utils/translate';

export default class AccountingAccountsIndexDetailsController extends Controller {
    @service('universe/menu-service') menuService;

    @tracked overlay = null;

    get tabs() {
        return [
            { label: translate('ledger-js.overview', 'Overview'), route: 'accounting.accounts.index.details.index' },
            { label: translate('ledger-js.general-ledger-2', 'General Ledger'), route: 'accounting.accounts.index.details.ledger' },
            ...registeredTabs(this.menuService, 'ledger:component:account:details', 'accounting.accounts.index.details.virtual'),
        ];
    }

    get actionButtons() {
        return [];
    }
}

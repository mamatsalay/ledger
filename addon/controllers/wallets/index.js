import Controller from '@ember/controller';
import { inject as service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';
import translate from '@fleetbase/ember-ui/utils/translate';

export default class WalletsIndexController extends Controller {
    @service hostRouter;
    @service notifications;
    @service modalsManager;
    @service fetch;

    queryParams = ['page', 'limit', 'sort', 'query', 'type'];

    @tracked page = 1;
    @tracked limit = 30;
    @tracked sort = '-created_at';
    @tracked query = null;
    @tracked type = null;
    @tracked table = null;

    columns = [
        { label: translate('ledger-js.name', 'Name'), valuePath: 'name', width: '200px', sortable: true },
        { label: translate('ledger-js.type', 'Type'), valuePath: 'type_label', width: '100px' },
        { label: translate('ledger-js.currency', 'Currency'), valuePath: 'currency', width: '80px' },
        { label: translate('ledger-js.balance', 'Balance'), valuePath: 'formatted_balance', width: '140px', sortable: true },
        { label: translate('ledger-js.status', 'Status'), valuePath: 'status_label', width: '100px', component: 'table/cell/status' },
    ];

    get actionButtons() {
        return [];
    }

    get bulkActions() {
        return [];
    }

    @task({ restartable: true }) *search(query) {
        yield Promise.resolve();
        this.query = query;
    }

    @action viewWallet(wallet) {
        this.hostRouter.transitionTo('console.ledger.wallets.index.details', wallet.id);
    }

    @action async freezeWallet(wallet) {
        try {
            await this.fetch.post(`wallets/${wallet.id}/freeze`, {}, { namespace: 'ledger/int/v1' });
            this.notifications.success(translate('ledger-js.wallet-frozen', 'Wallet frozen.'));
            this.hostRouter.refresh();
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @action async unfreezeWallet(wallet) {
        try {
            await this.fetch.post(`wallets/${wallet.id}/unfreeze`, {}, { namespace: 'ledger/int/v1' });
            this.notifications.success(translate('ledger-js.wallet-unfrozen', 'Wallet unfrozen.'));
            this.hostRouter.refresh();
        } catch (error) {
            this.notifications.serverError(error);
        }
    }

    @action reload() {
        return this.hostRouter.refresh();
    }
}

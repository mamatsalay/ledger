import Controller from '@ember/controller';
import { inject as service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';
import translate from '@fleetbase/ember-ui/utils/translate';

export default class SettingsGatewaysIndexController extends Controller {
    @service hostRouter;
    @service notifications;
    @service modalsManager;
    @service fetch;

    @tracked query = null;
    @tracked table = null;
    @tracked availableDrivers = [];

    columns = [
        { label: translate('ledger-js.name', 'Name'), valuePath: 'name', width: '180px' },
        { label: translate('ledger-js.driver', 'Driver'), valuePath: 'driver_label', width: '120px' },
        { label: translate('ledger-js.environment', 'Environment'), valuePath: 'environment', width: '100px' },
        { label: translate('ledger-js.status', 'Status'), valuePath: 'status_label', width: '90px', cellComponent: 'table/cell/status' },
    ];

    get actionButtons() {
        return [{ label: translate('ledger-js.add-gateway', 'Add Gateway'), icon: 'plus', type: 'primary', onClick: this.addGateway }];
    }

    @task({ restartable: true }) *search(query) {
        yield Promise.resolve();
        this.query = query;
    }

    @action addGateway() {
        this.hostRouter.transitionTo('console.ledger.payments.gateways.new');
    }

    @action viewGateway(gateway) {
        this.hostRouter.transitionTo('console.ledger.payments.gateways.details', gateway.id);
    }

    @action editGateway(gateway) {
        this.hostRouter.transitionTo('console.ledger.payments.gateways.edit', gateway);
    }

    @action async deleteGateway(gateway) {
        this.modalsManager.confirm({
            title: translate('ledger-js.remove-payment-gateway', 'Remove Payment Gateway?'),
            body: translate('ledger-js.this-will-remove-gateway-any-active-integrations', 'This will remove "{gateway}". Any active integrations using this gateway will stop working.', {
                gateway: gateway.name,
            }),
            confirm: async (modal) => {
                modal.startLoading();
                try {
                    await gateway.destroyRecord();
                    this.notifications.success(translate('ledger-js.gateway-removed', 'Gateway removed.'));
                    this.hostRouter.refresh();
                    modal.done();
                } catch (error) {
                    this.notifications.serverError(error);
                    modal.stopLoading();
                }
            },
        });
    }

    @action reload() {
        return this.hostRouter.refresh();
    }
}

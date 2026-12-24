import Controller from '@ember/controller';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import translate from '@fleetbase/ember-ui/utils/translate';

export default class SettingsGatewaysIndexDetailsController extends Controller {
    @service notifications;
    @service modalsManager;
    @service hostRouter;
    @service fetch;

    get tabs() {
        return [
            { label: translate('ledger-js.configuration', 'Configuration'), route: 'console.ledger.settings.gateways.index.details.index' },
            { label: translate('ledger-js.webhook-events', 'Webhook Events'), route: 'console.ledger.settings.gateways.index.details.webhooks' },
        ];
    }

    get actionButtons() {
        return [
            { label: translate('ledger-js.edit', 'Edit'), icon: 'pencil', type: 'default', onClick: this.editGateway },
            { label: translate('ledger-js.remove', 'Remove'), icon: 'trash', type: 'danger', onClick: this.deleteGateway },
        ];
    }

    @action editGateway() {
        this.hostRouter.transitionTo('console.ledger.payments.gateways.edit', this.model);
    }

    @action async deleteGateway() {
        this.modalsManager.confirm({
            title: translate('ledger-js.remove-payment-gateway', 'Remove Payment Gateway?'),
            body: translate('ledger-js.this-will-remove-model-any-active-integrations', 'This will remove "{model}". Any active integrations using this gateway will stop working.', {
                model: this.model.name,
            }),
            confirm: async (modal) => {
                modal.startLoading();
                try {
                    await this.model.destroyRecord();
                    this.notifications.success(translate('ledger-js.gateway-removed', 'Gateway removed.'));
                    this.hostRouter.transitionTo('console.ledger.payments.gateways.index');
                    modal.done();
                } catch (error) {
                    this.notifications.serverError(error);
                    modal.stopLoading();
                }
            },
        });
    }
}

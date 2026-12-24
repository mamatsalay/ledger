import Controller from '@ember/controller';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { registeredTabs } from '../../../../utils/extension-registry';
import translate from '@fleetbase/ember-ui/utils/translate';

export default class PaymentsWalletsIndexDetailsController extends Controller {
    @service('universe/menu-service') menuService;
    @service notifications;
    @service modalsManager;
    @service fetch;
    @service intl;

    get tabs() {
        return [
            { label: translate('ledger-js.overview', 'Overview'), route: 'payments.wallets.index.details.index' },
            { label: translate('ledger-js.transactions', 'Transactions'), route: 'payments.wallets.index.details.transactions' },
            ...registeredTabs(this.menuService, 'ledger:component:wallet:details', 'payments.wallets.index.details.virtual'),
        ];
    }

    get actionButtons() {
        const wallet = this.model;
        const frozen = wallet?.is_frozen;

        return [
            {
                id: 'top-up-wallet',
                label: translate('ledger-js.add-funds', 'Add Funds'),
                icon: 'plus-circle',
                type: 'primary',
                helpText: translate('ledger-js.add-funds-to-this-wallet-balance', 'Add funds to this wallet balance.'),
                onClick: this.topUpWallet,
            },
            {
                id: 'transfer-funds',
                label: translate('ledger-js.transfer', 'Transfer'),
                icon: 'exchange-alt',
                helpText: translate('ledger-js.transfer-funds-from-this-wallet-to-another', 'Transfer funds from this wallet to another wallet.'),
                onClick: this.transferFunds,
            },
            {
                id: 'toggle-freeze',
                label: frozen ? translate('ledger-js.unfreeze', 'Unfreeze') : translate('ledger-js.freeze', 'Freeze'),
                icon: frozen ? 'unlock' : 'lock',
                type: frozen ? 'default' : 'danger',
                helpText: frozen
                    ? translate('ledger-js.unfreeze-this-wallet-to-allow-debits', 'Unfreeze this wallet to allow debits.')
                    : translate('ledger-js.freeze-this-wallet-to-block-all-debits', 'Freeze this wallet to block all debits.'),
                onClick: frozen ? this.unfreezeWallet : this.freezeWallet,
            },
        ];
    }

    @action async freezeWallet() {
        const wallet = this.model;

        this.modalsManager.confirm({
            title: translate('ledger-js.freeze-wallet', 'Freeze {wallet}?', { wallet: wallet.name }),
            body: translate(
                'ledger-js.freezing-this-wallet-will-block-all-debit',
                'Freezing this wallet will block all debit transactions. Credits will still be accepted. You can unfreeze it at any time.'
            ),
            acceptButtonText: translate('ledger-js.freeze-wallet-2', 'Freeze Wallet'),
            acceptButtonIcon: 'lock',
            acceptButtonScheme: 'danger',
            confirm: async (modal) => {
                modal.startLoading();
                try {
                    await this.fetch.post(`wallets/${wallet.id}/freeze`, {}, { namespace: 'ledger/int/v1' });
                    this.notifications.success(translate('ledger-js.wallet-has-been-frozen', '{wallet} has been frozen.', { wallet: wallet.name }));
                    await wallet.reload();
                    modal.done();
                } catch (error) {
                    this.notifications.serverError(error);
                    modal.stopLoading();
                }
            },
        });
    }

    @action async unfreezeWallet() {
        const wallet = this.model;

        this.modalsManager.confirm({
            title: translate('ledger-js.unfreeze-wallet', 'Unfreeze {wallet}?', { wallet: wallet.name }),
            body: translate('ledger-js.unfreezing-this-wallet-will-restore-normal-opera', 'Unfreezing this wallet will restore normal operation and allow debit transactions.'),
            acceptButtonText: translate('ledger-js.unfreeze-wallet-2', 'Unfreeze Wallet'),
            acceptButtonIcon: 'unlock',
            confirm: async (modal) => {
                modal.startLoading();
                try {
                    await this.fetch.post(`wallets/${wallet.id}/unfreeze`, {}, { namespace: 'ledger/int/v1' });
                    this.notifications.success(translate('ledger-js.wallet-has-been-unfrozen', '{wallet} has been unfrozen.', { wallet: wallet.name }));
                    await wallet.reload();
                    modal.done();
                } catch (error) {
                    this.notifications.serverError(error);
                    modal.stopLoading();
                }
            },
        });
    }

    @action async topUpWallet() {
        const wallet = this.model;

        const options = {
            title: translate('ledger-js.add-funds-wallet', 'Add Funds — {wallet}', { wallet: wallet.name }),
            acceptButtonText: translate('ledger-js.add-funds', 'Add Funds'),
            acceptButtonIcon: 'plus-circle',
            wallet,
            amount: 0,
            description: '',
            setAmount: (centsValue) => {
                options.amount = centsValue;
            },
            setDescription: (event) => {
                options.description = event.target.value;
            },
            confirm: async (modal) => {
                if (!options.amount || options.amount <= 0) {
                    this.notifications.warning(translate('ledger-js.please-enter-a-valid-amount-greater-than', 'Please enter a valid amount greater than zero.'));
                    return;
                }
                modal.startLoading();
                try {
                    await this.fetch.post(
                        `wallets/${wallet.id}/credit`,
                        { amount: options.amount, description: options.description || translate('ledger-js.manual-top-up', 'Manual top-up') },
                        { namespace: 'ledger/int/v1' }
                    );
                    this.notifications.success(translate('ledger-js.funds-added-to-wallet', 'Funds added to {wallet}.', { wallet: wallet.name }));
                    await wallet.reload();
                    modal.done();
                } catch (error) {
                    this.notifications.serverError(error);
                    modal.stopLoading();
                }
            },
        };

        this.modalsManager.show('modals/wallet-top-up', options);
    }

    @action async transferFunds() {
        const wallet = this.model;

        const options = {
            title: translate('ledger-js.transfer-funds-wallet', 'Transfer Funds — {wallet}', { wallet: wallet.name }),
            acceptButtonText: translate('ledger-js.transfer', 'Transfer'),
            acceptButtonIcon: 'exchange-alt',
            wallet,
            toWallet: null,
            amount: 0,
            description: '',
            setToWallet: (selectedWallet) => {
                options.toWallet = selectedWallet;
            },
            setAmount: (centsValue) => {
                options.amount = centsValue;
            },
            setDescription: (event) => {
                options.description = event.target.value;
            },
            confirm: async (modal) => {
                if (!options.toWallet) {
                    this.notifications.warning(translate('ledger-js.please-select-a-destination-wallet', 'Please select a destination wallet.'));
                    return;
                }
                if (!options.amount || options.amount <= 0) {
                    this.notifications.warning(translate('ledger-js.please-enter-a-valid-amount-greater-than', 'Please enter a valid amount greater than zero.'));
                    return;
                }
                if (options.toWallet.id === wallet.id) {
                    this.notifications.warning(translate('ledger-js.cannot-transfer-funds-to-the-same-wallet', 'Cannot transfer funds to the same wallet.'));
                    return;
                }
                modal.startLoading();
                try {
                    await this.fetch.post(
                        `wallets/${wallet.id}/transfer`,
                        {
                            to_wallet_uuid: options.toWallet.id,
                            amount: options.amount,
                            description: options.description || translate('ledger-js.internal-transfer', 'Internal transfer'),
                        },
                        { namespace: 'ledger/int/v1' }
                    );
                    this.notifications.success(translate('ledger-js.funds-transferred-to-towallet', 'Funds transferred to {toWallet}.', { toWallet: options.toWallet.name }));
                    await wallet.reload();
                    modal.done();
                } catch (error) {
                    this.notifications.serverError(error);
                    modal.stopLoading();
                }
            },
        };

        this.modalsManager.show('modals/wallet-transfer', options);
    }
}

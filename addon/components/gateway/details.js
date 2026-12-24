import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { inject as service } from '@ember/service';
import { action } from '@ember/object';
import { task } from 'ember-concurrency';
import copyToClipboard from '@fleetbase/ember-core/utils/copy-to-clipboard';
import translate from '@fleetbase/ember-ui/utils/translate';

export default class GatewayDetailsComponent extends Component {
    @service fetch;
    @service notifications;
    @service modalsManager;
    @service hostRouter;

    @tracked diagnostics = null;
    @tracked lastActionResult = null;

    constructor() {
        super(...arguments);
        this.loadDiagnostics.perform();
    }

    get isTaler() {
        return this.args.resource?.driver === 'taler';
    }

    get gatewayId() {
        return this.args.resource?.id;
    }

    get section() {
        return this.args.section ?? 'overview';
    }

    get showOverview() {
        return this.section === 'overview';
    }

    get showSetup() {
        return this.section === 'setup';
    }

    get showDiagnostics() {
        return this.section === 'diagnostics';
    }

    get driverLabel() {
        const driver = this.args.resource?.driver;

        if (!driver) {
            return 'Gateway';
        }

        if (driver === 'taler') {
            return 'GNU Taler';
        }

        if (driver === 'qpay') {
            return 'QPay';
        }

        return driver.charAt(0).toUpperCase() + driver.slice(1);
    }

    get diagnosticSummary() {
        return this.diagnostics?.diagnostics ?? {};
    }

    get gatewaySummary() {
        return this.diagnostics?.gateway ?? {};
    }

    get webhookStatus() {
        return this.diagnosticSummary.webhook_registration ?? (this.args.resource?.webhook_url ? 'configured' : 'not_configured');
    }

    get lastWebhookAt() {
        return this.diagnosticSummary.last_webhook_received_at;
    }

    get lastPaymentAt() {
        return this.diagnosticSummary.last_payment_event_at;
    }

    get lastRefundAt() {
        return this.diagnosticSummary.last_refund_event_at;
    }

    get lastSettlementAt() {
        return this.diagnosticSummary.last_settlement_seen_at;
    }

    get reconciliationStatus() {
        return this.diagnosticSummary.last_reconciliation_status;
    }

    get credentialStatus() {
        return this.diagnosticSummary.credential_status ?? 'not_checked';
    }

    get lastCredentialTestedAt() {
        return this.diagnosticSummary.last_credential_tested_at;
    }

    get lastCredentialTestMessage() {
        return this.diagnosticSummary.last_credential_test_message;
    }

    get lastWebhookRegistrationAt() {
        return this.diagnosticSummary.last_webhook_registration_at;
    }

    get lastTestOrderAt() {
        return this.diagnosticSummary.last_test_order_at;
    }

    get lastTestOrderId() {
        return this.diagnosticSummary.last_test_order_id;
    }

    get credentialTileValue() {
        if (this.credentialStatus === 'success' || this.credentialStatus === 'ok') {
            return 'Verified';
        }

        if (this.credentialStatus === 'failed') {
            return 'Failed';
        }

        return translate('ledger-js.not-checked', 'Not Checked');
    }

    get credentialAccentClass() {
        if (this.credentialStatus === 'success' || this.credentialStatus === 'ok') {
            return 'ledger-gateway-kpi-accent-green';
        }

        if (this.credentialStatus === 'failed') {
            return 'ledger-gateway-kpi-accent-rose';
        }

        return 'ledger-gateway-kpi-accent-slate';
    }

    get webhookRegistrationResultMessage() {
        if (this.lastWebhookRegistrationAt) {
            return translate('ledger-js.provider-webhook-registration-completed', 'Provider webhook registration completed.');
        }

        if (this.webhookStatus === 'configured') {
            return translate('ledger-js.webhook-url-is-configured-but-no-registration', 'Webhook URL is configured, but no registration action has been recorded.');
        }

        return translate('ledger-js.no-provider-webhook-registration-stored', 'No provider webhook registration stored.');
    }

    get readinessItems() {
        return [
            {
                label: translate('ledger-js.connection', 'Connection'),
                value: this.args.resource?.status === 'active' ? 'Ready' : 'Inactive',
                status: this.args.resource?.status === 'active' ? 'ready' : 'inactive',
                icon: 'plug',
                caption:
                    this.args.resource?.status === 'active'
                        ? translate('ledger-js.available-on-invoices', 'Available on invoices')
                        : translate('ledger-js.not-used-at-checkout', 'Not used at checkout'),
                accentClass: this.args.resource?.status === 'active' ? 'ledger-gateway-kpi-accent-green' : 'ledger-gateway-kpi-accent-slate',
            },
            {
                label: translate('ledger-js.environment', 'Environment'),
                value: this.args.resource?.environment === 'live' ? 'Live' : 'Sandbox',
                status: this.args.resource?.environment ?? 'unknown',
                icon: 'server',
                caption:
                    this.args.resource?.environment === 'live'
                        ? translate('ledger-js.production-payments', 'Production payments')
                        : translate('ledger-js.testing-and-sandbox-use', 'Testing and sandbox use'),
                accentClass: this.args.resource?.environment === 'live' ? 'ledger-gateway-kpi-accent-blue' : 'ledger-gateway-kpi-accent-amber',
            },
            {
                label: translate('ledger-js.webhook', 'Webhook'),
                value: this.webhookStatus === 'configured' ? 'Configured' : 'Needs Setup',
                status: this.webhookStatus === 'configured' ? 'configured' : 'needs setup',
                icon: 'link',
                caption:
                    this.webhookStatus === 'configured'
                        ? translate('ledger-js.provider-callback-ready', 'Provider callback ready')
                        : translate('ledger-js.registration-needed', 'Registration needed'),
                accentClass: this.webhookStatus === 'configured' ? 'ledger-gateway-kpi-accent-green' : 'ledger-gateway-kpi-accent-amber',
            },
            {
                label: translate('ledger-js.credentials', 'Credentials'),
                value: this.credentialTileValue,
                status: this.credentialStatus,
                icon: 'key',
                caption: this.lastCredentialTestedAt
                    ? translate('ledger-js.last-provider-auth-test', 'Last provider auth test')
                    : translate('ledger-js.run-a-provider-check', 'Run a provider check'),
                accentClass: this.credentialAccentClass,
            },
        ];
    }

    get providerStatusRows() {
        return [
            {
                label: translate('ledger-js.driver', 'Driver'),
                value: this.driverLabel,
                icon: this.isTaler ? 'wallet' : 'plug',
            },
            {
                label: translate('ledger-js.mode', 'Mode'),
                value: this.args.resource?.environment === 'live' ? 'Live' : 'Sandbox',
                icon: this.args.resource?.environment === 'live' ? 'bolt' : 'flask',
            },
            {
                label: translate('ledger-js.credentials', 'Credentials'),
                value: this.credentialStatus === 'not_checked' ? 'Not checked' : this.credentialStatus,
                caption: this.lastCredentialTestMessage,
                date: this.lastCredentialTestedAt,
                icon: 'key',
                status: this.credentialStatus === 'success' || this.credentialStatus === 'ok' ? 'success' : this.credentialStatus === 'failed' ? 'danger' : 'warning',
            },
            {
                label: translate('ledger-js.webhook', 'Webhook'),
                value: this.webhookStatus === 'configured' ? 'Configured' : 'Needs setup',
                date: this.lastWebhookRegistrationAt ?? this.lastWebhookAt,
                icon: 'link',
                status: this.webhookStatus === 'configured' ? 'success' : 'warning',
            },
            {
                label: translate('ledger-js.payment', 'Payment'),
                value: this.lastPaymentAt ? 'Seen' : 'No payment yet',
                date: this.lastPaymentAt,
                icon: 'money-bill-transfer',
                status: this.lastPaymentAt ? 'success' : 'default',
            },
            {
                label: translate('ledger-js.refund', 'Refund'),
                value: this.lastRefundAt ? 'Seen' : 'No refund yet',
                date: this.lastRefundAt,
                icon: 'rotate-left',
                status: this.lastRefundAt ? 'success' : 'default',
            },
            {
                label: translate('ledger-js.settlement', 'Settlement'),
                value: this.reconciliationStatus ?? 'Not checked',
                date: this.lastSettlementAt,
                icon: 'scale-balanced',
                status: this.reconciliationStatus ? 'success' : 'warning',
            },
        ];
    }

    get setupIdentityRows() {
        return [
            {
                label: translate('ledger-js.name', 'Name'),
                value: this.args.resource?.name,
            },
            {
                label: translate('ledger-js.driver', 'Driver'),
                value: this.driverLabel,
            },
            {
                label: translate('ledger-js.public-id', 'Public ID'),
                value: this.args.resource?.public_id,
                mono: true,
                copyable: true,
            },
            {
                label: translate('ledger-js.status', 'Status'),
                value: this.args.resource?.status,
            },
            {
                label: translate('ledger-js.environment', 'Environment'),
                value: this.args.resource?.environment ?? (this.args.resource?.is_sandbox ? 'sandbox' : 'live'),
            },
            {
                label: translate('ledger-js.created', 'Created'),
                value: this.args.resource?.createdAt ?? this.args.resource?.created_at,
                date: true,
            },
        ];
    }

    get setupRoutingRows() {
        return [
            {
                label: translate('ledger-js.return-url', 'Return URL'),
                value: this.args.resource?.return_url,
                mono: true,
                copyable: true,
            },
            {
                label: translate('ledger-js.ledger-webhook-url', 'Ledger webhook URL'),
                value: this.args.resource?.system_webhook_url,
                mono: true,
                copyable: true,
            },
            {
                label: translate('ledger-js.provider-registered-callback', 'Provider registered callback'),
                value: this.args.resource?.webhook_url,
                displayValue:
                    this.args.resource?.webhook_url && this.args.resource?.webhook_url === this.args.resource?.system_webhook_url
                        ? 'Same as Ledger webhook URL'
                        : this.args.resource?.webhook_url,
                caption:
                    this.args.resource?.webhook_url && this.args.resource?.webhook_url === this.args.resource?.system_webhook_url
                        ? translate('ledger-js.the-provider-posts-events-to-the-ledger', 'The provider posts events to the Ledger webhook URL above.')
                        : null,
                mono: true,
                copyable: true,
            },
        ];
    }

    get setupConfigRows() {
        const configSummary = this.gatewaySummary.config_summary ?? [];

        if (configSummary.length) {
            return configSummary;
        }

        return [
            {
                label: translate('ledger-js.provider-credentials', 'Provider credentials'),
                value: 'Stored encrypted and hidden',
            },
        ];
    }

    get recentActivity() {
        return [
            this.activityItem('Webhook', this.diagnostics?.last_webhook, 'link'),
            this.activityItem('Payment', this.diagnostics?.last_payment, 'money-bill-transfer'),
            this.activityItem('Refund', this.diagnostics?.last_refund, 'rotate-left'),
            this.activityItem('Settlement', this.diagnostics?.last_settlement, 'scale-balanced', this.lastSettlementAt),
        ].filter(Boolean);
    }

    get diagnosticsResults() {
        const supported = this.supportedDiagnosticActions;

        return [
            {
                key: 'test-credentials',
                label: translate('ledger-js.credential-test', 'Credential test'),
                value: this.lastCredentialTestMessage ?? 'No credential test has been run.',
                date: this.lastCredentialTestedAt,
                status: this.credentialStatus === 'success' || this.credentialStatus === 'ok' ? 'success' : this.credentialStatus === 'failed' ? 'danger' : 'warning',
            },
            {
                key: 'register-webhook',
                label: translate('ledger-js.webhook-registration', 'Webhook registration'),
                value: this.webhookRegistrationResultMessage,
                date: this.lastWebhookRegistrationAt,
                status: this.lastWebhookRegistrationAt ? 'success' : 'warning',
            },
            {
                key: 'create-test-order',
                label: translate('ledger-js.test-order', 'Test order'),
                value: this.lastTestOrderId ? `Last order ${this.lastTestOrderId}` : 'No test order has been created.',
                date: this.lastTestOrderAt,
                status: this.lastTestOrderId ? 'success' : 'warning',
            },
        ].filter((result) => supported.includes(result.key));
    }

    /**
     * The diagnostic actions this gateway's driver implements, as Ledger reports them
     * (e.g. ['test-credentials', 'register-webhook']). Drivers opt in by implementing
     * testCredentials(), registerWebhook() or createTestOrder().
     */
    get supportedDiagnosticActions() {
        return this.gatewaySummary.diagnostic_actions ?? [];
    }

    get diagnosticActions() {
        const supported = this.supportedDiagnosticActions;

        if (!supported.length) {
            return [];
        }

        const provider = this.driverLabel;

        return [
            {
                key: 'test-credentials',
                title: translate('ledger-js.test-credentials', 'Test Credentials'),
                description: translate(
                    'ledger-js.checks-whether-ledger-can-authenticate-against-p',
                    'Checks whether Ledger can authenticate against {provider} with the stored credentials.',
                    { provider }
                ),
                expectedResult: 'Updates credential status and last checked time.',
                icon: this.testCredentials.isRunning ? 'spinner' : 'check-circle',
                isLoading: this.testCredentials.isRunning,
                task: this.testCredentials,
                primary: true,
            },
            {
                key: 'register-webhook',
                title: translate('ledger-js.register-webhook', 'Register Webhook'),
                description: translate(
                    'ledger-js.creates-or-updates-the-provider-webhook-so',
                    'Creates or updates the {provider} webhook so payment events route back to this exact gateway.',
                    { provider }
                ),
                expectedResult: 'Stores the registered webhook URL and routing payload.',
                icon: this.registerWebhook.isRunning ? 'spinner' : 'link',
                isLoading: this.registerWebhook.isRunning,
                task: this.registerWebhook,
                confirm: true,
                confirmTitle: `Register ${provider} webhook?`,
                confirmBody: `Ledger will create or update the webhook at ${provider} for this gateway.`,
            },
            {
                key: 'create-test-order',
                title: translate('ledger-js.create-test-order', 'Create Test Order'),
                description: translate('ledger-js.creates-a-small-sandbox-order-to-verify', 'Creates a small sandbox order to verify order creation and the payment redirect.'),
                expectedResult: 'Creates a provider test order and records its order id.',
                icon: this.createTestOrder.isRunning ? 'spinner' : 'flask',
                isLoading: this.createTestOrder.isRunning,
                task: this.createTestOrder,
                confirm: true,
                confirmTitle: `Create ${provider} test order?`,
                confirmBody: `Ledger will create a test order at ${provider}. No customer invoice is changed.`,
            },
        ]
            .filter((diagnosticAction) => supported.includes(diagnosticAction.key))
            .concat({
                key: 'refresh',
                title: translate('ledger-js.refresh-diagnostics', 'Refresh Diagnostics'),
                description: translate(
                    'ledger-js.reloads-the-latest-credential-webhook-payment-re',
                    'Reloads the latest credential, webhook, payment, refund, and settlement diagnostic data from Ledger.'
                ),
                expectedResult: 'No provider mutation; refreshes this screen only.',
                icon: this.loadDiagnostics.isRunning ? 'spinner' : 'rotate',
                isLoading: this.loadDiagnostics.isRunning,
                task: this.loadDiagnostics,
                secondary: true,
            });
    }

    get overviewActions() {
        return [
            ...this.diagnosticActions.filter((diagnosticAction) => diagnosticAction.key !== 'refresh'),
            {
                key: 'copy-webhook-url',
                title: translate('ledger-js.copy-webhook-url', 'Copy Webhook URL'),
                description: translate('ledger-js.copies-the-ledger-callback-url-for-manual', 'Copies the Ledger callback URL for manual provider setup.'),
                expectedResult: 'Use this when provider webhook registration is handled outside Ledger.',
                icon: 'copy',
                action: this.copySystemWebhookUrl,
                secondary: true,
            },
            {
                key: 'edit-settings',
                title: translate('ledger-js.edit-settings', 'Edit Settings'),
                description: translate('ledger-js.change-the-gateway-name-credentials-routing-stat', 'Change the gateway name, credentials, routing, status, or environment.'),
                expectedResult: 'Opens the gateway setup wizard for this existing gateway.',
                icon: 'pen-to-square',
                action: this.editGateway,
                secondary: true,
            },
        ];
    }

    activityItem(label, record, icon, fallbackDate) {
        if (!record && !fallbackDate) {
            return null;
        }

        return {
            label,
            icon,
            status: record?.status ?? record?.event_type ?? this.reconciliationStatus ?? 'seen',
            message: record?.message ?? record?.description ?? (label === 'Settlement' ? this.reconciliationStatus : null),
            date: record?.created_at ?? record?.createdAt ?? fallbackDate,
            reference: record?.gateway_reference_id ?? record?.id,
        };
    }

    @task({ restartable: true })
    *loadDiagnostics() {
        if (!this.gatewayId) return;

        try {
            this.diagnostics = yield this.fetch.get(`gateways/${this.gatewayId}/diagnostics`, {}, { namespace: 'ledger/int/v1' });
        } catch {
            this.diagnostics = null;
        }
    }

    @task({ drop: true })
    *testCredentials() {
        yield* this.runGatewayAction('test-credentials', `${this.driverLabel} credentials accepted.`);
    }

    @task({ drop: true })
    *createTestOrder() {
        yield* this.runGatewayAction('create-test-order', `${this.driverLabel} test order created.`);
    }

    @task({ drop: true })
    *registerWebhook() {
        yield* this.runGatewayAction('register-webhook', `${this.driverLabel} webhook registered.`);
    }

    @action runDiagnosticAction(diagnosticAction) {
        if (diagnosticAction.action) {
            return diagnosticAction.action();
        }

        if (diagnosticAction.confirm) {
            return this.modalsManager.confirm({
                title: diagnosticAction.confirmTitle,
                body: diagnosticAction.confirmBody,
                acceptButtonText: diagnosticAction.title,
                confirm: () => diagnosticAction.task.perform(),
            });
        }

        return diagnosticAction.task.perform();
    }

    @action editGateway() {
        return this.hostRouter.transitionTo('console.ledger.payments.gateways.edit', this.args.resource);
    }

    @action copySystemWebhookUrl() {
        const url = this.args.resource?.system_webhook_url;

        if (!url) {
            return this.notifications.warning(translate('ledger-js.no-system-webhook-url-is-available-yet', 'No system webhook URL is available yet.'));
        }

        copyToClipboard(url)
            .then(() => this.notifications.success(translate('ledger-js.system-webhook-url-copied', 'System webhook URL copied.')))
            .catch(() => this.notifications.error(translate('ledger-js.unable-to-copy-webhook-url', 'Unable to copy webhook URL.')));
    }

    *runGatewayAction(action, successMessage) {
        if (!this.gatewayId) return;

        try {
            const result = yield this.fetch.post(`gateways/${this.gatewayId}/${action}`, {}, { namespace: 'ledger/int/v1' });
            this.lastActionResult = result;
            this.notifications.success(result?.message ?? successMessage);
            yield this.loadDiagnostics.perform();
        } catch (error) {
            this.notifications.serverError(error);
        }
    }
}

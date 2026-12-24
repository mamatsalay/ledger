import Controller from '@ember/controller';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';
import { isArray } from '@ember/array';
import { MENU_REGISTRY, MENU_SECTIONS, UNSECTIONED, panelSlug, registeredMenuPanels } from '../utils/extension-registry';
import { VIEW_PERMISSION } from '../utils/accounting-sync';
import { shellState } from '@fleetbase/ember-ui/services/shell';
import translate from '@fleetbase/ember-ui/utils/translate';

export default class ApplicationController extends Controller {
    @service fetch;
    @service universe;
    @service('universe/menu-service') menuService;
    @service abilities;
    @service intl;

    routePrefix = 'console.ledger.';

    /**
     * In the canvas layout the dock flyout lists Ledger's pages from the `engine:ledger`
     * registry (`registerLedgerPages` in extension.js), so the sidebar is not yielded.
     */
    get isCanvas() {
        return shellState.isCanvas;
    }

    /**
     * The sidebar: Ledger's own sections, each with the items other extensions
     * registered for it in `engine:ledger`, then an "Extensions" group for
     * registered items with no section, then one group per registered menu panel.
     */
    get navigationItems() {
        return [...this.coreNavigationItems, this.extensionsBranch, ...this.registryPanelItems].filter((item) => item.children?.length || item.route || item.url || item.onClick);
    }

    get coreNavigationItems() {
        return [
            {
                label: translate('ledger-js.dashboard', 'Dashboard'),
                description: translate('ledger-js.ledger-dashboard-and-financial-overview', 'Ledger dashboard and financial overview.'),
                icon: 'chart-simple',
                route: 'console.ledger.home',
                keywords: ['overview', 'metrics', 'finance dashboard'],
            },
            {
                id: 'billing',
                label: translate('ledger-js.billing', 'Billing'),
                description: translate('ledger-js.invoices-and-reusable-invoice-templates', 'Invoices and reusable invoice templates.'),
                icon: 'file-invoice-dollar',
                children: this.withRegistryItems('billing', [
                    {
                        label: translate('ledger-js.invoices', 'Invoices'),
                        description: translate('ledger-js.create-send-and-manage-customer-invoices', 'Create, send, and manage customer invoices.'),
                        icon: 'file-invoice-dollar',
                        route: 'console.ledger.billing.invoices.index',
                        keywords: ['receivables', 'customers', 'payments due'],
                    },
                    {
                        label: translate('ledger-js.invoice-templates', 'Invoice Templates'),
                        description: translate('ledger-js.design-reusable-invoice-templates', 'Design reusable invoice templates.'),
                        icon: 'file-code',
                        route: 'console.ledger.billing.invoice-templates.index',
                        keywords: ['templates', 'invoice design', 'documents'],
                    },
                ]),
            },
            {
                id: 'payments',
                label: translate('ledger-js.payments', 'Payments'),
                description: translate('ledger-js.transactions-wallets-and-payment-gateways', 'Transactions, wallets, and payment gateways.'),
                icon: 'money-bill-transfer',
                children: this.withRegistryItems('payments', [
                    {
                        label: translate('ledger-js.transactions', 'Transactions'),
                        description: translate('ledger-js.review-payment-and-wallet-transaction-history', 'Review payment and wallet transaction history.'),
                        icon: 'money-bill-transfer',
                        route: 'console.ledger.payments.transactions.index',
                        keywords: ['payments', 'charges', 'refunds', 'settlements'],
                    },
                    {
                        label: translate('ledger-js.wallets', 'Wallets'),
                        description: translate('ledger-js.manage-company-customer-and-driver-wallets', 'Manage company, customer, and driver wallets.'),
                        icon: 'wallet',
                        route: 'console.ledger.payments.wallets.index',
                        keywords: ['balances', 'top ups', 'payouts'],
                    },
                    {
                        label: translate('ledger-js.driver-cash', 'Driver cash'),
                        description: translate('ledger-js.cash-on-delivery-drivers-hold-and-their', 'Cash on delivery drivers hold, and their hand-ins as journal entries.'),
                        icon: 'money-bill-wave',
                        route: 'console.ledger.payments.driver-cash',
                        keywords: ['cash on delivery', 'cod', 'driver float', 'hand-in', 'cash in transit'],
                    },
                    {
                        label: translate('ledger-js.cash-desk', 'Cash desk'),
                        description: translate('ledger-js.take-cash-from-drivers-at-the-depot', 'Take cash from drivers at the depot: your hand-over code, counts and confirmations.'),
                        icon: 'cash-register',
                        route: 'console.ledger.payments.cash-desk',
                        keywords: ['cash on delivery', 'cod', 'depot', 'hand-over code', 'count'],
                    },
                    {
                        label: translate('ledger-js.gateways', 'Gateways'),
                        description: translate('ledger-js.configure-payment-gateway-integrations', 'Configure payment gateway integrations.'),
                        icon: 'credit-card',
                        route: 'console.ledger.payments.gateways.index',
                        keywords: ['stripe', 'payment providers', 'checkout'],
                    },
                ]),
            },
            {
                id: 'accounting',
                label: translate('ledger-js.accounting', 'Accounting'),
                description: translate('ledger-js.chart-of-accounts-journals-and-general-ledger', 'Chart of accounts, journals, and general ledger.'),
                icon: 'calculator',
                children: this.withRegistryItems('accounting', [
                    {
                        label: translate('ledger-js.chart-of-accounts', 'Chart of Accounts'),
                        description: translate('ledger-js.manage-the-ledger-account-structure', 'Manage the ledger account structure.'),
                        icon: 'sitemap',
                        route: 'console.ledger.accounting.accounts.index',
                        keywords: ['accounts', 'coa', 'accounting'],
                    },
                    {
                        label: translate('ledger-js.journal-entries', 'Journal Entries'),
                        description: translate('ledger-js.browse-and-create-double-entry-journal-entries', 'Browse and create double-entry journal entries.'),
                        icon: 'book',
                        route: 'console.ledger.accounting.journal.index',
                        keywords: ['journals', 'debits', 'credits'],
                    },
                    {
                        label: translate('ledger-js.general-ledger-2', 'General Ledger'),
                        description: translate('ledger-js.review-posted-activity-across-accounts', 'Review posted activity across accounts.'),
                        icon: 'scroll',
                        route: 'console.ledger.accounting.general-ledger',
                        keywords: ['ledger', 'posted transactions', 'account activity'],
                    },
                ]),
            },
            {
                id: 'reports',
                label: translate('ledger-js.reports', 'Reports'),
                description: translate('ledger-js.financial-statements-and-operational-reports', 'Financial statements and operational reports.'),
                icon: 'chart-line',
                children: this.withRegistryItems('reports', [
                    {
                        label: translate('ledger-js.income-statement', 'Income Statement'),
                        description: translate('ledger-js.revenue-expenses-and-net-income', 'Revenue, expenses, and net income.'),
                        icon: 'chart-line',
                        route: 'console.ledger.reports.income-statement',
                        keywords: ['profit and loss', 'pnl', 'revenue', 'expenses'],
                    },
                    {
                        label: translate('ledger-js.balance-sheet-2', 'Balance Sheet'),
                        description: translate('ledger-js.assets-liabilities-and-equity', 'Assets, liabilities, and equity.'),
                        icon: 'scale-balanced',
                        route: 'console.ledger.reports.balance-sheet',
                        keywords: ['assets', 'liabilities', 'equity'],
                    },
                    {
                        label: translate('ledger-js.trial-balance-2', 'Trial Balance'),
                        description: translate('ledger-js.debit-and-credit-balances-by-account', 'Debit and credit balances by account.'),
                        icon: 'list-check',
                        route: 'console.ledger.reports.trial-balance',
                        keywords: ['debits', 'credits', 'balances'],
                    },
                    {
                        label: translate('ledger-js.cash-flow-2', 'Cash Flow'),
                        description: translate('ledger-js.cash-movement-over-the-selected-period', 'Cash movement over the selected period.'),
                        icon: 'water',
                        route: 'console.ledger.reports.cash-flow',
                        keywords: ['cash', 'inflow', 'outflow'],
                    },
                    {
                        label: translate('ledger-js.ar-aging-2', 'AR Aging'),
                        description: translate('ledger-js.outstanding-receivables-by-age-bucket', 'Outstanding receivables by age bucket.'),
                        icon: 'clock',
                        route: 'console.ledger.reports.ar-aging',
                        keywords: ['receivables', 'overdue invoices', 'aging'],
                    },
                    {
                        label: translate('ledger-js.wallet-summary', 'Wallet Summary'),
                        description: translate('ledger-js.wallet-balances-and-activity-summary', 'Wallet balances and activity summary.'),
                        icon: 'wallet',
                        route: 'console.ledger.reports.wallet-summary',
                        keywords: ['wallet report', 'balances'],
                    },
                ]),
            },
            {
                id: 'settings',
                label: translate('ledger-js.settings', 'Settings'),
                description: translate('ledger-js.ledger-billing-payment-and-accounting-settings', 'Ledger billing, payment, and accounting settings.'),
                icon: 'gear',
                children: this.withRegistryItems('settings', [
                    {
                        label: translate('ledger-js.invoice-settings', 'Invoice Settings'),
                        description: translate('ledger-js.configure-invoice-numbering-defaults-and-templat', 'Configure invoice numbering, defaults, and templates.'),
                        icon: 'file-invoice',
                        route: 'console.ledger.settings.invoice',
                        keywords: ['invoice defaults', 'numbering', 'template'],
                    },
                    {
                        label: translate('ledger-js.payment-settings', 'Payment Settings'),
                        description: translate('ledger-js.configure-payment-defaults-and-gateway-behavior', 'Configure payment defaults and gateway behavior.'),
                        icon: 'gear',
                        route: 'console.ledger.settings.payment',
                        keywords: ['payments', 'gateway defaults'],
                    },
                    {
                        label: translate('ledger-js.accounting-settings', 'Accounting Settings'),
                        description: translate('ledger-js.configure-accounting-automation-and-posting-beha', 'Configure accounting automation and posting behavior.'),
                        icon: 'calculator',
                        route: 'console.ledger.settings.accounting',
                        keywords: ['journal automation', 'posting', 'accounts'],
                    },
                    {
                        label: this.intl.t('accounting-sync.title'),
                        description: this.intl.t('accounting-sync.menu-description'),
                        icon: 'rotate',
                        route: 'console.ledger.settings.accounting-sync',
                        permission: VIEW_PERMISSION,
                        keywords: ['xero', 'quickbooks', 'accounting system', 'sync', 'integration'],
                    },
                ]),
            },
        ];
    }

    get registeredMenuItems() {
        const menuItems = this.menuService.getMenuItems(MENU_REGISTRY);

        return isArray(menuItems) ? [...menuItems] : [];
    }

    get registeredMenuPanels() {
        return registeredMenuPanels(this.menuService);
    }

    /** Registered items with no section, or with one Ledger does not have. */
    get unsectionedMenuItems() {
        return this.registeredMenuItems.filter((menuItem) => !MENU_SECTIONS.includes(menuItem.section));
    }

    get extensionsBranch() {
        return {
            id: UNSECTIONED,
            label: this.intl.t('menu.extensions'),
            icon: 'puzzle-piece',
            children: this.sortByPriority(this.unsectionedMenuItems.filter((menuItem) => !menuItem.renderComponentInPlace).map((menuItem) => this.registryItem(menuItem))),
        };
    }

    get registryPanelItems() {
        return this.sortByPriority(
            this.registeredMenuPanels.map((panel) => {
                const slug = panelSlug(panel);
                const children = this.sortByPriority((panel.items ?? []).filter((menuItem) => !menuItem.renderComponentInPlace).map((menuItem) => this.registryItem(menuItem, slug)));

                return {
                    id: slug,
                    label: panel.intl ? this.intl.t(panel.intl) : panel.title,
                    icon: panel.icon,
                    visible: panel.visible,
                    permission: panel.permission,
                    priority: panel.priority,
                    keywords: [panel.slug, panel.title, panel.intl].filter(Boolean),
                    children,
                };
            })
        );
    }

    /**
     * Registered items that render their component in the sidebar footer instead
     * of opening a page, keyed by the section being viewed (`root` at the top level).
     */
    get footerRegistryComponents() {
        const inPlace = (menuItems) => menuItems.filter((menuItem) => menuItem.renderComponentInPlace && menuItem.component && this.canSee(menuItem));
        const components = { root: inPlace(this.unsectionedMenuItems) };

        components[UNSECTIONED] = components.root;
        MENU_SECTIONS.forEach((section) => {
            components[section] = inPlace(this.registeredMenuItems.filter((menuItem) => menuItem.section === section));
        });
        this.registeredMenuPanels.forEach((panel) => {
            components[panelSlug(panel)] = inPlace(panel.items ?? []);
        });

        return components;
    }

    canSee(menuItem) {
        if (menuItem.visible === false) {
            return false;
        }

        return !menuItem.permission || this.abilities.can(menuItem.permission);
    }

    /**
     * A sidebar item for a registered menu item. Clicking it opens the item's
     * component on the `virtual` route, at `/ledger/<section>/<slug>`.
     */
    registryItem(menuItem, fallbackSection = UNSECTIONED) {
        const section = menuItem.section ?? fallbackSection;
        const registryMenuItem = {
            ...menuItem,
            _virtual: true,
            section,
            // The navigator marks an item active by its route; these all share the virtual one.
            route: undefined,
            label: menuItem.intl ? this.intl.t(menuItem.intl) : (menuItem.title ?? menuItem.label),
            description: menuItem.description,
            icon: menuItem.icon,
            iconPrefix: menuItem.iconPrefix,
            permission: menuItem.permission,
            visible: menuItem.visible,
            keywords: [menuItem.slug, menuItem.view, section, menuItem.title, menuItem.label, menuItem.intl, ...(menuItem.keywords ?? [])].filter(Boolean),
            activeWhen: ({ routeName, router }) => this.isVirtualRouteActive(routeName, router, section, menuItem.slug, menuItem.view),
        };

        registryMenuItem.onClick = () => this.universe.transitionMenuItem(`${this.routePrefix}virtual`, registryMenuItem);

        return registryMenuItem;
    }

    isVirtualRouteActive(routeName, router, section, slug, view = null) {
        if (routeName !== `${this.routePrefix}virtual`) {
            return false;
        }

        const { params = {}, queryParams = {} } = router?.currentRoute ?? {};

        return params.section === section && params.slug === slug && (!view || queryParams.view === view);
    }

    /**
     * Ledger's own items of a section, with the items registered for that section
     * merged in by `priority`. Ledger's items take their position as priority
     * (0, 1, 2…); a registered item defaults to 9, so it goes last unless it
     * asks for a place, e.g. `priority: 0.5` to sit second.
     */
    withRegistryItems(section, items) {
        const registryItems = this.registeredMenuItems.filter((menuItem) => menuItem.section === section && !menuItem.renderComponentInPlace).map((menuItem) => this.registryItem(menuItem));

        return this.sortByPriority([...items.map((item, index) => ({ priority: index, ...item })), ...registryItems]);
    }

    sortByPriority(items = []) {
        return [...items]
            .map((item, index) => ({ item, index }))
            .sort((a, b) => {
                const priorityOrder = (a.item.priority ?? 0) - (b.item.priority ?? 0);

                if (priorityOrder !== 0) {
                    return priorityOrder;
                }

                return a.index - b.index;
            })
            .map(({ item }) => item);
    }

    @action
    async searchNavigation({ query, limit = 12 }) {
        const trimmedQuery = query?.trim();

        if (!trimmedQuery) {
            return [];
        }

        try {
            const response = await this.fetch.get(
                'search',
                {
                    query: trimmedQuery,
                    limit,
                },
                {
                    namespace: 'ledger/int/v1',
                }
            );

            return response.results ?? [];
        } catch (_) {
            return [];
        }
    }
}

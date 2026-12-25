<?php

use Fleetbase\FleetOps\Models\Order;
use Fleetbase\Ledger\Http\Controllers\Internal\v1\LoadFinanceController;
use Fleetbase\Ledger\Models\CreditApplication;
use Fleetbase\Ledger\Models\LoadCost;
use Fleetbase\Ledger\Models\LoadFinance;
use Fleetbase\Ledger\Services\LoadFinanceService;
use Fleetbase\Ledger\Support\ExchangeRates;
use Fleetbase\Ledger\Tests\CreditNotes\CreditNoteWorld as World;
use Fleetbase\Ledger\Tests\CreditNotes\WorldAuthGuard;
use Fleetbase\Ledger\Tests\CreditNotes\WorldUser;
use Illuminate\Database\Capsule\Manager as Capsule;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Str;

require_once __DIR__ . '/CreditNotes/CreditNoteWorld.php';

/*
 * What a load earns: a price in one currency, a carrier paid in another, advances, rates kept with
 * the load, and the invoice made from the price.
 */
beforeEach(function () {
    World::boot();
    CreditApplication::forgetReady();
    LoadFinance::forgetReady();
    $schema = Capsule::schema('testing');
    $schema->table('orders', function (Blueprint $table) {
        foreach (['id', 'public_id', 'internal_id', 'company_uuid', 'customer_uuid', 'customer_type', 'facilitator_uuid', 'facilitator_type', 'driver_assigned_uuid', 'payload_uuid', 'purchase_rate_uuid', 'tracking_number_uuid', 'type', 'status', 'meta'] as $column) {
            $table->text($column)->nullable();
        }
    });
    foreach (['places' => ['owner_uuid', 'city', 'name', 'street1'], 'payloads' => ['pickup_uuid', 'dropoff_uuid'], 'purchase_rates' => [], 'entities' => ['payload_uuid'], 'custom_field_values' => ['subject_uuid'], 'waypoints' => ['payload_uuid', 'place_uuid', 'order'], 'tracking_numbers' => ['owner_uuid', 'tracking_number', 'code'], 'tracking_statuses' => ['tracking_number_uuid', 'code'], 'companies' => ['name', 'currency'], 'drivers' => ['user_uuid', 'vendor_uuid']] as $name => $columns) {
        $schema->create($name, function (Blueprint $table) use ($columns) {
            $table->string('uuid')->nullable();
            array_map(fn ($column) => $table->string($column)->nullable(), $columns);
            $table->softDeletes();
            $table->timestamps();
        });
    }
    Capsule::table('contacts')->insert(['uuid' => 'customer', 'name' => 'ООО Клиент']);
    Capsule::table('places')->insert([['uuid' => 'tashkent', 'city' => 'Ташкент', 'name' => null], ['uuid' => 'moscow', 'city' => null, 'name' => 'Склад Москва']]);
    Capsule::table('payloads')->insert(['uuid' => 'payload', 'pickup_uuid' => 'tashkent', 'dropoff_uuid' => 'moscow']);
    $this->order = function (string $tracking, array $more = []) {
        $uuid = (string) Str::uuid();
        Capsule::table('tracking_numbers')->insert(['uuid' => "t-{$tracking}", 'tracking_number' => $tracking]);
        Capsule::table('orders')->insert($more + ['uuid' => $uuid, 'public_id' => "order_{$tracking}", 'company_uuid' => World::COMPANY, 'customer_uuid' => 'customer', 'customer_type' => Fleetbase\FleetOps\Models\Contact::class, 'payload_uuid' => 'payload', 'tracking_number_uuid' => "t-{$tracking}", 'type' => 'freight', 'status' => 'created', 'created_at' => '2026-12-10 12:00:00', 'updated_at' => now()]);

        return $uuid;
    };
    $this->loads = new LoadFinanceService();
    $this->find  = fn (string $uuid) => Order::where('uuid', $uuid)->first();
    $this->show  = fn (string $uuid) => $this->loads->show(($this->find)($uuid));
    // 3000 USD from the customer, 25 300 000 UZS to the carrier: 2000 USD at 12650
    $this->load = function (string $tracking = 'A') {
        $uuid  = ($this->order)($tracking);
        $order = ($this->find)($uuid);
        $this->loads->save($order, ['currency' => 'usd', 'price' => 300000, 'rates' => [['of' => 'USD', 'to' => 'UZS', 'rate' => 12650]]]);
        $cost = $this->loads->saveCost($order, ['kind' => 'carrier', 'payee' => 'ИП Каримов', 'amount' => 2530000000, 'currency' => 'UZS', 'due_on' => '2020-01-01']);

        return [$uuid, $cost];
    };
});
afterEach(function () {
    CreditApplication::forgetReady();
    LoadFinance::forgetReady();
    World::tearDown();
});

test('a rate works both ways, in the minor units each currency is kept in', function () {
    $rates = new ExchangeRates([['of' => 'usd', 'to' => 'uzs', 'rate' => '12650'], ['of' => 'USD', 'to' => 'JPY', 'rate' => 150], ['of' => 'USD', 'to' => 'RUB', 'rate' => 0], ['of' => 'USD', 'to' => 'USD', 'rate' => 2], 'nonsense']);

    expect($rates->all())->toBe([['of' => 'USD', 'to' => 'UZS', 'rate' => 12650.0], ['of' => 'USD', 'to' => 'JPY', 'rate' => 150.0]])
        ->and($rates->convert(100, 'USD', 'UZS'))->toBe(1265000)
        ->and($rates->convert(1265000, 'UZS', 'USD'))->toBe(100)
        // yen have no hundredths
        ->and($rates->convert(100, 'USD', 'JPY'))->toBe(150)
        ->and($rates->convert(150, 'JPY', 'USD'))->toBe(100)
        ->and($rates->convert(5, 'USD', 'USD'))->toBe(5)
        ->and($rates->convert(0, 'RUB', 'USD'))->toBe(0)
        ->and($rates->convert(5, 'RUB', 'USD'))->toBeNull()
        ->and((new ExchangeRates(null))->all())->toBe([]);
});

test('a load earns its price less what the carrier is paid in another currency', function () {
    [$uuid] = ($this->load)();
    $load   = ($this->show)($uuid);

    expect($load['totals'])->toBe(['price' => 300000, 'cost' => 200000, 'profit' => 100000, 'margin' => 33.3, 'billed' => 0, 'received' => 0, 'paid_out' => 0, 'owed_to_us' => 300000, 'owed_by_us' => 200000])
        ->and($load['missing_rates'])->toBe([])
        ->and($load['order'])->toMatchArray(['route' => 'Ташкент – Склад Москва', 'customer' => 'ООО Клиент', 'carrier' => null])
        ->and($load['costs'][0])->toMatchArray(['payee' => 'ИП Каримов', 'is_overdue' => true, 'in_base' => 200000]);

    // a currency nobody gave a rate for: the profit is unknown, not wrong
    $this->loads->saveCost(($this->find)($uuid), ['kind' => 'customs', 'amount' => 900000, 'currency' => 'RUB']);
    $load = ($this->show)($uuid);
    expect($load['missing_rates'])->toBe(['RUB'])
        ->and($load['totals'])->toMatchArray(['price' => 300000, 'cost' => null, 'profit' => null, 'margin' => null, 'owed_by_us' => null])
        ->and($load['suggested_rates'])->toBe([]);

    // the last rate used on another load is offered
    $other = ($this->find)(($this->order)('B'));
    $this->loads->save($other, ['rates' => [['of' => 'USD', 'to' => 'RUB', 'rate' => 90]]]);
    expect(($this->show)($uuid)['suggested_rates'])->toBe([['of' => 'USD', 'to' => 'RUB', 'rate' => 90.0]]);
});

test('a load nobody entered money for shows nothing, in the company\'s usual currency', function () {
    $uuid = ($this->order)('A');
    expect(($this->show)($uuid))->toMatchArray(['currency' => 'USD', 'price' => null, 'costs' => [], 'invoices' => []])
        ->and(($this->show)($uuid)['totals'])->toMatchArray(['price' => null, 'cost' => 0, 'profit' => null, 'owed_to_us' => 0]);

    Capsule::table('companies')->insert(['uuid' => World::COMPANY, 'currency' => 'UZS']);
    expect($this->loads->usualCurrency(World::COMPANY))->toBe('UZS');
    $this->loads->save(($this->find)($uuid), ['currency' => 'RUB', 'notes' => 'x']);
    expect($this->loads->usualCurrency(World::COMPANY))->toBe('RUB')
        ->and(fn () => $this->loads->save(($this->find)($uuid), ['currency' => 'XXQ']))->toThrow(InvalidArgumentException::class, 'There is no currency XXQ.');
});

test('a carrier is paid in parts, never more than agreed', function () {
    [$uuid, $cost] = ($this->load)();
    $advance       = $this->loads->pay($cost, ['amount' => 1265000000, 'paid_on' => '2026-12-11', 'method' => 'cash'], 'user-1');

    $load = ($this->show)($uuid);
    expect($load['totals'])->toMatchArray(['paid_out' => 100000, 'owed_by_us' => 100000, 'profit' => 100000])
        ->and($load['costs'][0]['payments'])->toBe([['id' => $advance->uuid, 'amount' => 1265000000, 'paid_on' => '2026-12-11', 'method' => 'cash', 'reference' => null]])
        ->and(fn () => $this->loads->pay($cost, ['amount' => 1265000001]))->toThrow(InvalidArgumentException::class, 'This is more than is left to pay.');

    $order = ($this->find)($uuid);
    $same  = ['kind' => 'carrier', 'amount' => 2530000000, 'currency' => 'UZS'];
    expect(fn () => $this->loads->saveCost($order, ['currency' => 'USD'] + $same, $cost))->toThrow(InvalidArgumentException::class, 'This cost has payments in UZS.')
        ->and(fn () => $this->loads->saveCost($order, ['amount' => 5] + $same, $cost))->toThrow(InvalidArgumentException::class, 'More than this was paid already.')
        ->and(fn () => $this->loads->removeCost($cost))->toThrow(InvalidArgumentException::class, 'This cost has payments.');

    $this->loads->pay($cost, ['amount' => 1265000000]);
    expect(($this->show)($uuid)['costs'][0])->toMatchArray(['due' => 0, 'is_overdue' => false]);
});

test('the agreed price is what the invoice asks for, and its payments are what the customer paid', function () {
    [$uuid]  = ($this->load)();
    $invoice = World::invoices()->createFromOrders([($this->find)($uuid)]);

    expect((int) $invoice->total_amount)->toBe(300000)
        ->and($invoice->currency)->toBe('USD')
        ->and($invoice->items->first()->description)->toBe('Перевозка груза: Ташкент – Склад Москва, заказ A');

    World::invoices()->recordPayment($invoice, 120000);
    $load = ($this->show)($uuid);
    expect($load['invoices'][0])->toMatchArray(['number' => $invoice->number, 'currency' => 'USD', 'billed' => 300000, 'paid' => 120000, 'due' => 180000])
        ->and($load['totals'])->toMatchArray(['billed' => 300000, 'received' => 120000, 'owed_to_us' => 180000]);

    // raised after billing: the rest is owed too, though not billed
    $this->loads->save(($this->find)($uuid), ['price' => 350000]);
    expect(($this->show)($uuid)['totals'])->toMatchArray(['price' => 350000, 'owed_to_us' => 230000]);

    // without a price of its own a load earns what was billed, and a void invoice bills nothing
    $this->loads->save(($this->find)($uuid), ['price' => null]);
    expect(($this->show)($uuid)['totals'])->toMatchArray(['price' => 300000, 'profit' => 100000]);
    Capsule::table('ledger_invoices')->where('uuid', $invoice->uuid)->update(['status' => 'void']);
    expect(($this->show)($uuid)['totals'])->toMatchArray(['price' => null, 'profit' => null, 'received' => 0]);
});

test('an invoice for several loads is shared by their own lines', function () {
    [$a] = ($this->load)('A');
    [$b] = ($this->load)('B');
    $this->loads->save(($this->find)($b), ['price' => 100000]);
    $invoice = World::invoices()->createFromOrders([($this->find)($a), ($this->find)($b)]);
    World::invoices()->recordPayment($invoice, 200000);

    expect(($this->show)($a)['totals'])->toMatchArray(['billed' => 300000, 'received' => 150000, 'owed_to_us' => 150000])
        ->and(($this->show)($b)['totals'])->toMatchArray(['billed' => 100000, 'received' => 50000, 'owed_to_us' => 50000]);
});

test('the report adds up what is known, per currency, and says what is not', function () {
    ($this->load)('A');
    ($this->load)('B');
    ($this->order)('C');
    ($this->order)('D', ['status' => 'canceled']);
    ($this->order)('E', ['created_at' => '2026-11-30 23:00:00']);
    ($this->order)('F', ['company_uuid' => 'another']);
    $rubles = ($this->find)(($this->order)('G', ['status' => 'canceled']));
    $this->loads->save($rubles, ['currency' => 'RUB']);
    $this->loads->saveCost($rubles, ['kind' => 'carrier', 'amount' => 700, 'currency' => 'RUB']);

    $report = $this->loads->report(World::COMPANY, '2026-12-01', '2026-12-31');
    $loads  = collect($report['loads'])->keyBy('label');
    expect($loads->keys()->sort()->values()->all())->toBe(['A', 'B', 'C', 'G'])
        ->and($loads['A'])->toMatchArray(['carrier' => 'ИП Каримов', 'profit' => 100000, 'is_overdue' => true])
        ->and($loads['C']['profit'])->toBeNull()
        ->and($report['is_partial'])->toBeFalse()
        ->and(collect($report['totals'])->keyBy('currency')['USD'])->toMatchArray(['loads' => 2, 'incomplete' => 0, 'price' => 600000, 'cost' => 400000, 'profit' => 200000, 'owed_to_us' => 600000, 'owed_by_us' => 400000])
        // C has no money yet, so it is counted in the currency used last
        ->and(collect($report['totals'])->keyBy('currency')['RUB'])->toMatchArray(['loads' => 2, 'incomplete' => 2, 'profit' => 0, 'owed_by_us' => 700]);
});

test('the console reads and changes a load through one controller, within the company', function () {
    $controller = new LoadFinanceController($this->loads);
    $uuid       = ($this->order)('A');
    $foreign    = ($this->order)('F', ['company_uuid' => 'another']);
    $load       = fn ($response) => World::json($response)['load'];

    $body = $load($controller->update('order_A', World::request(['currency' => 'USD', 'price' => 5000])));
    expect($body)->toMatchArray(['price' => 5000, 'price_currency' => 'USD', 'can_update' => true]);

    $body = $load($controller->addCost($uuid, World::request(['kind' => 'fuel', 'amount' => 1000, 'currency' => 'USD'])));
    $cost = $body['costs'][0]['id'];
    $body = $load($controller->updateCost($uuid, $cost, World::request(['kind' => 'fuel', 'amount' => 1500, 'currency' => 'USD'])));
    expect($body['totals']['profit'])->toBe(3500);

    $body = $load($controller->pay($uuid, $cost, World::request(['amount' => 500])));
    expect($body['costs'][0]['due'])->toBe(1000);
    expect($controller->removeCost($uuid, $cost)->getStatusCode())->toBe(422);
    $body = $load($controller->removePayment($uuid, $cost, $body['costs'][0]['payments'][0]['id']));
    expect($body['costs'][0]['due'])->toBe(1500)
        ->and($load($controller->removeCost($uuid, $cost))['costs'])->toBe([]);

    expect($load($controller->invoice($uuid, World::invoices()))['invoices'])->toHaveCount(1)
        ->and($controller->invoice($uuid, World::invoices())->getStatusCode())->toBe(422)
        ->and(World::json($controller->index(World::request(['start' => '2026-12-01', 'end' => '2026-12-31'])))['loads'])->toHaveCount(1)
        ->and($load($controller->show($uuid))['order']['label'])->toBe('A')
        ->and(fn () => $controller->show($foreign))->toThrow(ModelNotFoundException::class)
        ->and(LoadCost::count())->toBe(0);
});

test('what a load earns is only for who may see it', function () {
    foreach (['ledger view load-finance', 'ledger update load-finance'] as $name) {
        Capsule::table('permissions')->insert(['id' => (string) Str::uuid(), 'name' => $name, 'guard_name' => 'sanctum']);
    }
    $user = new WorldUser(['name' => 'Dispatcher']);
    $user->setRawAttributes(['uuid' => 'user-1', 'type' => 'user']);
    WorldAuthGuard::$active = true;
    WorldAuthGuard::$user   = $user;
    $controller             = new LoadFinanceController($this->loads);
    $uuid                   = ($this->order)('A');

    expect($controller->show($uuid)->getStatusCode())->toBe(403)
        ->and($controller->index(World::request([]))->getStatusCode())->toBe(403);
    $user->allowed = ['ledger view load-finance'];
    expect(World::json($controller->show($uuid))['load']['can_update'])->toBeFalse()
        ->and($controller->update($uuid, World::request(['price' => 1]))->getStatusCode())->toBe(403);
});

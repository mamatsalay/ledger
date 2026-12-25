<?php

use Fleetbase\FleetOps\Models\Order;
use Fleetbase\Ledger\Models\LoadCost;
use Fleetbase\Ledger\Support\OrderPaperPay;
use Fleetbase\Ledger\Tests\CreditNotes\CreditNoteWorld as World;
use Illuminate\Database\Capsule\Manager as Capsule;

require_once __DIR__ . '/CreditNotes/CreditNoteWorld.php';

beforeEach(fn () => World::boot());
afterEach(fn () => World::tearDown());

test('the carrier\'s order says what the carrier is paid, and nothing else that was spent', function () {
    $order = (new Order())->forceFill(['uuid' => 'order-1', 'company_uuid' => World::COMPANY]);
    $cost  = fn (string $kind, int $amount, string $currency) => LoadCost::create(['company_uuid' => World::COMPANY, 'order_uuid' => 'order-1', 'kind' => $kind, 'amount' => $amount, 'currency' => $currency]);

    expect(OrderPaperPay::of($order))->toBeNull();

    $cost('carrier', 2530000000, 'UZS');
    $cost('customs', 900000, 'RUB');
    expect(OrderPaperPay::of($order))->toBe('25 300 000 UZS');

    $cost('carrier', 100000, 'UZS');
    $cost('carrier', 50050, 'USD');
    expect(OrderPaperPay::of($order))->toBe('25 301 000 UZS + 500,50 USD');

    // yen have no hundredths
    Capsule::table('ledger_load_costs')->delete();
    $cost('carrier', 150000, 'JPY');
    expect(OrderPaperPay::of($order))->toBe('150 000 JPY');
});

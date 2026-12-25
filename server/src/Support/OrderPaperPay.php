<?php

namespace Fleetbase\Ledger\Support;

use Fleetbase\FleetOps\Models\Order;
use Fleetbase\FleetOps\Support\OrderPapers;
use Fleetbase\Ledger\Models\LoadCost;

/**
 * What the carrier of a load is paid, on the order Fleet-Ops prints for that carrier. Whoever may
 * not see the money of loads does not see that paper either.
 */
class OrderPaperPay
{
    public static function register(): void
    {
        // A Fleet-Ops of before the papers is fine without this.
        if (class_exists(OrderPapers::class)) {
            OrderPapers::usePay(fn () => Permissions::refusal('view', 'load-finance') === null, [static::class, 'of'](...));
        }
    }

    /** `25 300 000 UZS`, or `1 000 USD + 2 500 000 UZS`; null while nothing was agreed. */
    public static function of(Order $order): ?string
    {
        $sums = LoadCost::where('order_uuid', $order->uuid)->where('kind', 'carrier')->orderBy('id')->get()->groupBy('currency')
            ->map(function ($costs, string $currency) {
                $amount = $costs->sum('amount') / ExchangeRates::minorUnits($currency);

                return number_format($amount, floor($amount) === (float) $amount ? 0 : 2, ',', ' ') . ' ' . $currency;
            });

        return $sums->isEmpty() ? null : $sums->implode(' + ');
    }
}

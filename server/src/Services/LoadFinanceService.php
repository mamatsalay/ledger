<?php

namespace Fleetbase\Ledger\Services;

use Fleetbase\FleetOps\Models\Order;
use Fleetbase\Ledger\Models\Invoice;
use Fleetbase\Ledger\Models\LoadCost;
use Fleetbase\Ledger\Models\LoadFinance;
use Fleetbase\Ledger\Models\LoadPayment;
use Fleetbase\Ledger\Support\ExchangeRates;
use Fleetbase\Ledger\Support\OrderBilling;
use Fleetbase\Models\Company;
use Fleetbase\Types\Currency;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * What a load earns: the customer's price less the carrier's pay and other costs, each in its own
 * currency, at the rates agreed for that load. What the customer paid comes from the load's
 * invoices; what went out is written down here.
 *
 * None of this is posted to the chart of accounts, whose balances add amounts up without looking at
 * their currency: sums and dollars in one balance would be worse than none.
 */
class LoadFinanceService
{
    /** Statuses of an invoice that asks for nothing. */
    private const CLOSED = ['void', 'voided', 'cancelled', 'canceled'];

    /** The most loads one report reads. */
    public const REPORT_LIMIT = 1000;

    /** One load with everything the console shows of its money. */
    public function show(Order $order): array
    {
        $finance = LoadFinance::where('order_uuid', $order->uuid)->first();
        $costs   = LoadCost::with('payments')->where('order_uuid', $order->uuid)->orderBy('id')->get();
        $money   = $this->work($order, $finance, $costs, $this->invoicesOf([$order->uuid])->get($order->uuid, collect()));

        return $money + [
            'order'            => ['id' => $order->uuid, 'public_id' => $order->public_id, 'label' => OrderBilling::label($order), 'customer' => $this->nameOf($order->customer), 'carrier' => $this->carrierOf($order), 'route' => $this->routeOf($order)],
            'notes'            => $finance?->notes,
            'suggested_rates'  => $this->suggestedRates($order->company_uuid, $money['currency'], $money['missing_rates']),
        ];
    }

    /** @param array{currency?: string, price?: ?int, price_currency?: ?string, rates?: array, notes?: ?string} $input */
    public function save(Order $order, array $input): LoadFinance
    {
        $finance = LoadFinance::firstOrNew(['order_uuid' => $order->uuid], ['company_uuid' => $order->company_uuid, 'currency' => $this->usualCurrency($order->company_uuid)]);
        foreach (['currency', 'price_currency'] as $field) {
            if (!empty($input[$field])) {
                $finance->{$field} = $this->currency($input[$field]);
            }
        }
        if (array_key_exists('price', $input)) {
            $finance->price = $input['price'];
        }
        if (array_key_exists('notes', $input)) {
            $finance->notes = $input['notes'];
        }
        if (array_key_exists('rates', $input)) {
            $finance->rates = (new ExchangeRates($input['rates']))->all();
        }
        $finance->price_currency ??= $finance->currency;
        $finance->save();

        return $finance;
    }

    /** Adds a cost, or changes `$cost`. */
    public function saveCost(Order $order, array $input, ?LoadCost $cost = null): LoadCost
    {
        return DB::transaction(function () use ($order, $input, $cost) {
            $cost     = $cost ? LoadCost::with('payments')->lockForUpdate()->findOrFail($cost->getKey()) : new LoadCost(['company_uuid' => $order->company_uuid, 'order_uuid' => $order->uuid]);
            $currency = $this->currency($input['currency']);
            $paid     = $cost->exists ? $cost->paid() : 0;
            if ($paid > 0 && $currency !== $cost->currency) {
                throw new \InvalidArgumentException('This cost has payments in ' . $cost->currency . '. Remove them before changing its currency.');
            }
            if ($input['amount'] < $paid) {
                throw new \InvalidArgumentException('More than this was paid already. Remove a payment first.');
            }
            $cost->fill([
                'kind'        => $input['kind'],
                'payee'       => $input['payee'] ?? null,
                'description' => $input['description'] ?? null,
                'amount'      => $input['amount'],
                'currency'    => $currency,
                'due_on'      => $input['due_on'] ?? null,
            ])->save();

            return $cost;
        });
    }

    public function removeCost(LoadCost $cost): void
    {
        if ($cost->payments()->exists()) {
            throw new \InvalidArgumentException('This cost has payments. Remove them first.');
        }
        $cost->delete();
    }

    public function pay(LoadCost $cost, array $input, ?string $userUuid = null): LoadPayment
    {
        return DB::transaction(function () use ($cost, $input, $userUuid) {
            // Two people writing down the same payment: the second one waits, then sees it is paid.
            $cost = LoadCost::with('payments')->lockForUpdate()->findOrFail($cost->getKey());
            if ($input['amount'] > $cost->due()) {
                throw new \InvalidArgumentException('This is more than is left to pay.');
            }

            return LoadPayment::create([
                'company_uuid' => $cost->company_uuid,
                'cost_uuid'    => $cost->uuid,
                'user_uuid'    => $userUuid,
                'amount'       => $input['amount'],
                'paid_on'      => $input['paid_on'] ?? now()->toDateString(),
                'method'       => $input['method'] ?? null,
                'reference'    => $input['reference'] ?? null,
            ]);
        });
    }

    /**
     * Every load made in a period with what it earned, and the sums per currency profits are counted in.
     * A load without a price or a rate is listed and counted, but never guessed into the sums.
     */
    public function report(string $companyUuid, string $start, string $end): array
    {
        $orders = Order::query()
            ->with(['customer', 'facilitator', 'driverAssigned.vendor', 'payload.pickup', 'payload.dropoff', 'trackingNumber'])
            ->where('company_uuid', $companyUuid)
            ->whereBetween('created_at', [$start . ' 00:00:00', $end . ' 23:59:59'])
            ->orderByDesc('created_at')
            ->limit(self::REPORT_LIMIT + 1)
            ->get();
        $isPartial = $orders->count() > self::REPORT_LIMIT;
        $orders    = $orders->take(self::REPORT_LIMIT);
        $ids       = $orders->pluck('uuid')->all();
        $finances  = LoadFinance::whereIn('order_uuid', $ids)->get()->keyBy('order_uuid');
        $costs     = LoadCost::with('payments')->whereIn('order_uuid', $ids)->orderBy('id')->get()->groupBy('order_uuid');
        $invoices  = $this->invoicesOf($ids);
        $usual     = $this->usualCurrency($companyUuid);

        $rows   = [];
        $totals = [];
        foreach ($orders as $order) {
            $own   = $costs->get($order->uuid, collect());
            $money = $this->work($order, $finances->get($order->uuid), $own, $invoices->get($order->uuid, collect()), $usual);
            // a canceled order counts only for what was spent on it
            if ($order->status === 'canceled' && $own->isEmpty()) {
                continue;
            }
            $sums   = $money['totals'];
            $rows[] = [
                'id'            => $order->uuid,
                'public_id'     => $order->public_id,
                'label'         => OrderBilling::label($order),
                'created_at'    => $order->created_at?->toIso8601String(),
                'status'        => $order->status,
                'customer'      => $this->nameOf($order->customer),
                'carrier'       => $own->firstWhere('kind', 'carrier')?->payee ?? $this->carrierOf($order),
                'route'         => $this->routeOf($order),
                'currency'      => $money['currency'],
                'missing_rates' => $money['missing_rates'],
                'is_overdue'    => collect($money['costs'])->contains('is_overdue', true),
            ] + $sums;

            $total = $totals[$money['currency']] ?? ['currency' => $money['currency'], 'loads' => 0, 'incomplete' => 0, 'price' => 0, 'cost' => 0, 'profit' => 0, 'owed_to_us' => 0, 'owed_by_us' => 0];
            $total['loads']++;
            if ($sums['profit'] === null) {
                $total['incomplete']++;
            } else {
                foreach (['price', 'cost', 'profit'] as $sum) {
                    $total[$sum] += $sums[$sum];
                }
            }
            $total['owed_to_us'] += $sums['owed_to_us'] ?? 0;
            $total['owed_by_us'] += $sums['owed_by_us'] ?? 0;
            $totals[$money['currency']] = $total;
        }

        return ['period' => ['start' => $start, 'end' => $end], 'loads' => $rows, 'totals' => array_values($totals), 'is_partial' => $isPartial];
    }

    /** The currency the company last counted a profit in, else its own, else USD. */
    public function usualCurrency(string $companyUuid): string
    {
        $last = LoadFinance::where('company_uuid', $companyUuid)->latest('id')->value('currency')
            ?? Company::where('uuid', $companyUuid)->value('currency');

        return Currency::has($last ? strtoupper($last) : null) ? strtoupper($last) : 'USD';
    }

    /**
     * @param Collection<int, LoadCost>                                                                                              $costs
     * @param Collection<int, array{id: string, number: string, status: string, currency: string, billed: int, paid: int, due: int}> $invoices
     */
    private function work(Order $order, ?LoadFinance $finance, Collection $costs, Collection $invoices, ?string $usual = null): array
    {
        $base    = $finance?->currency ?? $usual ?? $this->usualCurrency($order->company_uuid);
        $rates   = new ExchangeRates($finance?->rates);
        $missing = [];
        $inBase  = function (int $amount, string $from) use ($rates, $base, &$missing): ?int {
            $converted = $rates->convert($amount, $from, $base);
            if ($converted === null) {
                $missing[$from] = $from;
            }

            return $converted;
        };
        // one amount without a rate leaves the whole sum unknown, not smaller
        $sum = fn (Collection $amounts): ?int => $amounts->containsStrict(null) ? null : (int) $amounts->sum();

        $hasPrice = $finance?->price !== null;
        $billed   = $sum($invoices->map(fn ($invoice) => $inBase($invoice['billed'], $invoice['currency'])));
        $received = $sum($invoices->map(fn ($invoice) => $inBase($invoice['paid'], $invoice['currency'])));
        $unpaid   = $sum($invoices->map(fn ($invoice) => $inBase($invoice['due'], $invoice['currency'])));
        $price    = $hasPrice ? $inBase($finance->price, $finance->price_currency) : ($invoices->isEmpty() ? null : $billed);

        $lines = $costs->map(function (LoadCost $cost) use ($inBase) {
            $due = $cost->due();

            return [
                'id'          => $cost->uuid,
                'kind'        => $cost->kind,
                'payee'       => $cost->payee,
                'description' => $cost->description,
                'amount'      => $cost->amount,
                'currency'    => $cost->currency,
                'paid'        => $cost->paid(),
                'due'         => $due,
                'due_on'      => $cost->due_on?->toDateString(),
                'is_overdue'  => $due > 0 && $cost->due_on && $cost->due_on->toDateString() < now()->toDateString(),
                'in_base'     => $inBase($cost->amount, $cost->currency),
                'paid_base'   => $inBase($cost->paid(), $cost->currency),
                'due_base'    => $inBase($due, $cost->currency),
                'payments'    => $cost->payments->map(fn (LoadPayment $payment) => ['id' => $payment->uuid, 'amount' => $payment->amount, 'paid_on' => $payment->paid_on->toDateString(), 'method' => $payment->method, 'reference' => $payment->reference])->all(),
            ];
        });
        $cost   = $sum($lines->pluck('in_base'));
        $profit = $price === null || $cost === null ? null : $price - $cost;
        // not invoiced yet is owed too
        $toBill = $hasPrice && $price !== null && $billed !== null ? max(0, $price - $billed) : 0;

        return [
            'currency'       => $base,
            'price'          => $finance?->price,
            'price_currency' => $finance?->price_currency ?? $base,
            'rates'          => $rates->all(),
            'missing_rates'  => array_values($missing),
            'invoices'       => $invoices->values()->all(),
            'costs'          => $lines->values()->all(),
            'totals'         => [
                'price'      => $price,
                'cost'       => $cost,
                'profit'     => $profit,
                'margin'     => $profit !== null && $price > 0 ? round($profit / $price * 100, 1) : null,
                'billed'     => $billed,
                'received'   => $received,
                'paid_out'   => $sum($lines->pluck('paid_base')),
                'owed_to_us' => $unpaid === null || ($hasPrice && $price === null) ? null : $unpaid + $toBill,
                'owed_by_us' => $sum($lines->pluck('due_base')),
            ],
        ];
    }

    /**
     * The invoices of each order: on one that bills several, the order's share by its own lines.
     *
     * @return Collection<string, Collection>
     */
    private function invoicesOf(array $orderUuids): Collection
    {
        $wanted  = array_flip($orderUuids);
        $byOrder = [];
        Invoice::withoutEagerLoads()->with('items')
            ->whereNotIn('status', self::CLOSED)
            ->where(fn ($query) => $query->whereIn('order_uuid', $orderUuids)->orWhereHas('items', fn ($items) => $items->whereIn('order_uuid', $orderUuids)))
            ->orderBy('id')
            ->get()
            ->each(function (Invoice $invoice) use (&$byOrder, $wanted) {
                $total  = (int) $invoice->total_amount;
                $shares = $invoice->order_uuid
                    ? collect([$invoice->order_uuid => $total])
                    : $invoice->items->whereNotNull('order_uuid')->groupBy('order_uuid')->map(fn ($items) => (int) $items->sum(fn ($item) => (int) $item->amount + (int) $item->tax_amount));
                foreach ($shares as $orderUuid => $billed) {
                    if (!isset($wanted[$orderUuid])) {
                        continue;
                    }
                    $part                  = $total > 0 ? $billed / $total : 0;
                    $byOrder[$orderUuid][] = [
                        'id'       => $invoice->uuid,
                        'number'   => $invoice->number,
                        'status'   => $invoice->status,
                        'currency' => strtoupper((string) $invoice->currency),
                        'billed'   => $billed,
                        'paid'     => (int) round((int) $invoice->amount_paid * $part),
                        'due'      => (int) round((int) $invoice->balance * $part),
                    ];
                }
            });

        return collect($byOrder)->map(fn ($invoices) => collect($invoices));
    }

    /** The rates last used for the currencies that lack one, to start from. */
    private function suggestedRates(string $companyUuid, string $base, array $missing): array
    {
        if (!$missing) {
            return [];
        }
        $recent = LoadFinance::where('company_uuid', $companyUuid)->whereNotNull('rates')->latest('updated_at')->limit(50)->get(['rates'])->map(fn ($finance) => new ExchangeRates($finance->rates));

        return collect($missing)
            ->map(fn (string $currency) => $recent->map(fn (ExchangeRates $rates) => $rates->between($currency, $base))->first(fn ($rate) => $rate !== null))
            ->filter()->values()->all();
    }

    private function currency(string $code): string
    {
        $code = strtoupper($code);
        if (!Currency::has($code)) {
            throw new \InvalidArgumentException("There is no currency {$code}.");
        }

        return $code;
    }

    /** Who carries it: the subcontractor on the order, else the driver's own company, else the driver. */
    private function carrierOf(Order $order): ?string
    {
        return $this->nameOf($order->facilitator) ?? $this->nameOf($order->driverAssigned?->vendor) ?? $this->nameOf($order->driverAssigned);
    }

    private function nameOf(mixed $party): ?string
    {
        return data_get($party, 'name') ?: null;
    }

    /** "Tashkent – Moscow", as far as the places are known. */
    public static function routeOf(Order $order): ?string
    {
        $places = array_filter(array_map(
            fn ($place) => data_get($place, 'city') ?: data_get($place, 'name') ?: data_get($place, 'street1'),
            [data_get($order, 'payload.pickup'), data_get($order, 'payload.dropoff')]
        ));

        return $places ? implode(' – ', $places) : null;
    }
}

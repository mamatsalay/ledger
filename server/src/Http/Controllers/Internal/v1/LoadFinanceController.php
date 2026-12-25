<?php

namespace Fleetbase\Ledger\Http\Controllers\Internal\v1;

use Fleetbase\FleetOps\Models\Order;
use Fleetbase\Http\Controllers\Controller;
use Fleetbase\Ledger\Models\LoadCost;
use Fleetbase\Ledger\Models\LoadPayment;
use Fleetbase\Ledger\Services\InvoiceService;
use Fleetbase\Ledger\Services\LoadFinanceService;
use Fleetbase\Ledger\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * The money of a load: the customer's price, the carrier's pay and other costs, and the profit.
 *
 *   GET    ledger/int/v1/loads?start=2026-12-01&end=2026-12-31   what every load earned
 *   GET    ledger/int/v1/loads/{order}
 *   PUT    ledger/int/v1/loads/{order}                           price, currency, exchange rates, notes
 *   POST   ledger/int/v1/loads/{order}/invoice                   bills the price to the customer
 *   POST   ledger/int/v1/loads/{order}/costs                     PUT and DELETE …/costs/{cost}
 *   POST   ledger/int/v1/loads/{order}/costs/{cost}/payments     DELETE …/payments/{payment}
 *
 * Needs `ledger view load-finance` to read and `ledger update load-finance` to change anything:
 * what a load earns is not for everybody who may see the order.
 */
class LoadFinanceController extends Controller
{
    private const MOST = 'max:9000000000000000';

    public function __construct(protected LoadFinanceService $loads)
    {
    }

    public function index(Request $request): JsonResponse
    {
        if ($why = Permissions::refusal('view', 'load-finance')) {
            return response()->error($why, 403);
        }
        $request->validate(['start' => 'required|date_format:Y-m-d', 'end' => 'required|date_format:Y-m-d|after_or_equal:start']);

        return response()->json($this->loads->report((string) session('company'), $request->input('start'), $request->input('end')));
    }

    public function show(string $order): JsonResponse
    {
        if ($why = Permissions::refusal('view', 'load-finance')) {
            return response()->error($why, 403);
        }

        return $this->answer($this->order($order));
    }

    public function update(string $order, Request $request): JsonResponse
    {
        return $this->change($order, function (Order $order) use ($request) {
            $request->validate([
                'currency'       => 'nullable|string|size:3',
                'price'          => 'nullable|integer|min:0|' . self::MOST,
                'price_currency' => 'nullable|string|size:3',
                'rates'          => 'nullable|array|max:20',
                'rates.*.of'     => 'required|string|size:3',
                'rates.*.to'     => 'required|string|size:3',
                'rates.*.rate'   => 'required|numeric|gt:0',
                'notes'          => 'nullable|string|max:2000',
            ]);
            $this->loads->save($order, $request->only(['currency', 'price', 'price_currency', 'rates', 'notes']));
        });
    }

    public function invoice(string $order, InvoiceService $invoices): JsonResponse
    {
        if ($why = Permissions::refusal('create-from-order')) {
            return response()->error($why, 403);
        }

        return $this->change($order, fn (Order $order) => $invoices->createFromOrders([$order]));
    }

    public function addCost(string $order, Request $request): JsonResponse
    {
        return $this->change($order, fn (Order $order) => $this->loads->saveCost($order, $this->costInput($request)));
    }

    public function updateCost(string $order, string $cost, Request $request): JsonResponse
    {
        return $this->change($order, fn (Order $order) => $this->loads->saveCost($order, $this->costInput($request), $this->cost($order, $cost)));
    }

    public function removeCost(string $order, string $cost): JsonResponse
    {
        return $this->change($order, fn (Order $order) => $this->loads->removeCost($this->cost($order, $cost)));
    }

    public function pay(string $order, string $cost, Request $request): JsonResponse
    {
        return $this->change($order, function (Order $order) use ($cost, $request) {
            $request->validate([
                'amount'    => 'required|integer|min:1|' . self::MOST,
                'paid_on'   => 'nullable|date_format:Y-m-d',
                'method'    => 'nullable|string|max:40',
                'reference' => 'nullable|string|max:255',
            ]);
            $this->loads->pay($this->cost($order, $cost), $request->only(['amount', 'paid_on', 'method', 'reference']), session('user'));
        });
    }

    public function removePayment(string $order, string $cost, string $payment): JsonResponse
    {
        return $this->change($order, fn (Order $order) => LoadPayment::where('cost_uuid', $this->cost($order, $cost)->uuid)->where('uuid', $payment)->firstOrFail()->delete());
    }

    /** Runs a change and answers with the load as it is afterwards. */
    private function change(string $id, \Closure $change): JsonResponse
    {
        if ($why = Permissions::refusal('update', 'load-finance')) {
            return response()->error($why, 403);
        }
        $order = $this->order($id);
        try {
            $change($order);
        } catch (\InvalidArgumentException $e) {
            return response()->error($e->getMessage(), 422);
        }

        return $this->answer($order);
    }

    private function answer(Order $order): JsonResponse
    {
        return response()->json(['load' => $this->loads->show($order) + ['can_update' => Permissions::refusal('update', 'load-finance') === null]]);
    }

    private function costInput(Request $request): array
    {
        $request->validate([
            'kind'        => 'required|string|in:' . implode(',', LoadCost::KINDS),
            'payee'       => 'nullable|string|max:255',
            'description' => 'nullable|string|max:500',
            'amount'      => 'required|integer|min:1|' . self::MOST,
            'currency'    => 'required|string|size:3',
            'due_on'      => 'nullable|date_format:Y-m-d',
        ]);

        return $request->only(['kind', 'payee', 'description', 'amount', 'currency', 'due_on']);
    }

    private function order(string $id): Order
    {
        return Order::where('company_uuid', session('company'))->where(fn ($order) => $order->where('uuid', $id)->orWhere('public_id', $id))->firstOrFail();
    }

    private function cost(Order $order, string $id): LoadCost
    {
        return LoadCost::where('order_uuid', $order->uuid)->where('uuid', $id)->firstOrFail();
    }
}

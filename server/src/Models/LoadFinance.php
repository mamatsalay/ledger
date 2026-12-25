<?php

namespace Fleetbase\Ledger\Models;

use Fleetbase\Casts\Json;
use Fleetbase\Models\Model;
use Fleetbase\Traits\HasUuid;
use Illuminate\Support\Facades\Schema;

/**
 * What the customer pays for a load, the currency its profit is counted in (`currency`), and the
 * exchange rates agreed for it: `[{of: 'USD', to: 'UZS', rate: 12650}]`, one USD being 12650 UZS.
 * The rates stay with the load, so a later rate does not change an old profit.
 */
class LoadFinance extends Model
{
    use HasUuid;

    protected $table = 'ledger_load_finances';

    protected $payloadKey = 'load_finance';

    protected $fillable = ['company_uuid', 'order_uuid', 'currency', 'price', 'price_currency', 'rates', 'notes'];

    protected $casts = ['price' => 'integer', 'rates' => Json::class];

    private static bool $ready = false;

    /** Whether this server has the tables: orders are billed as before until its migrations ran. */
    public static function ready(): bool
    {
        return self::$ready = self::$ready || Schema::connection((new self())->getConnectionName())->hasTable('ledger_load_finances');
    }

    public static function forgetReady(): void
    {
        self::$ready = false;
    }

    /** The load's agreed price, when somebody entered one. */
    public static function priced(?string $orderUuid): ?self
    {
        return $orderUuid && self::ready() ? self::where('order_uuid', $orderUuid)->whereNotNull('price')->first() : null;
    }
}

<?php

namespace Fleetbase\Ledger\Models;

use Fleetbase\Models\Model;
use Fleetbase\Traits\HasUuid;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * Something a load costs: the carrier's pay, customs, a permit. Paid in its own currency, in one or
 * several payments (an advance and the rest is usual).
 */
class LoadCost extends Model
{
    use HasUuid;
    use SoftDeletes;

    public const KINDS = ['carrier', 'customs', 'border', 'fuel', 'insurance', 'storage', 'other'];

    protected $table = 'ledger_load_costs';

    protected $payloadKey = 'load_cost';

    protected $fillable = ['company_uuid', 'order_uuid', 'kind', 'payee', 'description', 'amount', 'currency', 'due_on'];

    protected $casts = ['amount' => 'integer', 'due_on' => 'date:Y-m-d'];

    public function payments(): HasMany
    {
        return $this->hasMany(LoadPayment::class, 'cost_uuid', 'uuid')->orderBy('paid_on')->orderBy('id');
    }

    public function paid(): int
    {
        return (int) $this->payments->sum('amount');
    }

    public function due(): int
    {
        return $this->amount - $this->paid();
    }
}

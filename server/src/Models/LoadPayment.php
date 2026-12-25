<?php

namespace Fleetbase\Ledger\Models;

use Fleetbase\Models\Model;
use Fleetbase\Traits\HasUuid;
use Illuminate\Database\Eloquent\SoftDeletes;

/** Money that went out for a load's cost, in that cost's currency. */
class LoadPayment extends Model
{
    use HasUuid;
    use SoftDeletes;

    protected $table = 'ledger_load_payments';

    protected $payloadKey = 'load_payment';

    protected $fillable = ['company_uuid', 'cost_uuid', 'user_uuid', 'amount', 'paid_on', 'method', 'reference'];

    protected $casts = ['amount' => 'integer', 'paid_on' => 'date:Y-m-d'];
}

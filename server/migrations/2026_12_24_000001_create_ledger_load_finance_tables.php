<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The money of one load (a Fleet-Ops order): what the customer pays, what the carrier and others are
 * paid, in whatever currencies, and the exchange rates agreed for it.
 */
return new class extends Migration {
    public function up(): void
    {
        if (!Schema::hasTable('ledger_load_finances')) {
            Schema::create('ledger_load_finances', function (Blueprint $table) {
                $table->id();
                $table->uuid('uuid')->unique();
                $table->char('company_uuid', 36)->index();
                $table->char('order_uuid', 36)->unique();
                $table->char('currency', 3);
                $table->bigInteger('price')->nullable();
                $table->char('price_currency', 3)->nullable();
                $table->json('rates')->nullable();
                $table->text('notes')->nullable();
                $table->softDeletes();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('ledger_load_costs')) {
            Schema::create('ledger_load_costs', function (Blueprint $table) {
                $table->id();
                $table->uuid('uuid')->unique();
                $table->char('company_uuid', 36)->index();
                $table->char('order_uuid', 36)->index();
                $table->string('kind', 20);
                $table->string('payee')->nullable();
                $table->string('description', 500)->nullable();
                $table->bigInteger('amount');
                $table->char('currency', 3);
                $table->date('due_on')->nullable();
                $table->softDeletes();
                $table->timestamps();
            });
        }

        if (!Schema::hasTable('ledger_load_payments')) {
            Schema::create('ledger_load_payments', function (Blueprint $table) {
                $table->id();
                $table->uuid('uuid')->unique();
                $table->char('company_uuid', 36)->index();
                $table->char('cost_uuid', 36)->index();
                $table->char('user_uuid', 36)->nullable();
                $table->bigInteger('amount');
                $table->date('paid_on');
                $table->string('method', 40)->nullable();
                $table->string('reference')->nullable();
                $table->softDeletes();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('ledger_load_payments');
        Schema::dropIfExists('ledger_load_costs');
        Schema::dropIfExists('ledger_load_finances');
    }
};

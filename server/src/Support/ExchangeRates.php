<?php

namespace Fleetbase\Ledger\Support;

use Fleetbase\Types\Currency;

/**
 * A load's own exchange rates, each kept the way people say it (`1 USD = 12650 UZS`) and used in
 * both directions, so no precision is lost turning it round.
 */
class ExchangeRates
{
    /** @var array<int, array{of: string, to: string, rate: float}> */
    private array $rates = [];

    public function __construct(?array $rates)
    {
        foreach ($rates ?? [] as $rate) {
            $of   = strtoupper((string) data_get($rate, 'of'));
            $to   = strtoupper((string) data_get($rate, 'to'));
            $each = (float) data_get($rate, 'rate');
            if ($of !== '' && $to !== '' && $of !== $to && $each > 0) {
                $this->rates[] = ['of' => $of, 'to' => $to, 'rate' => $each];
            }
        }
    }

    /** @return array<int, array{of: string, to: string, rate: float}> */
    public function all(): array
    {
        return $this->rates;
    }

    /** The rate between two currencies, whichever way round it was entered. */
    public function between(string $one, string $other): ?array
    {
        foreach ($this->rates as $rate) {
            if ([$rate['of'], $rate['to']] === [$one, $other] || [$rate['of'], $rate['to']] === [$other, $one]) {
                return $rate;
            }
        }

        return null;
    }

    /** An amount in minor units of `$from`, in minor units of `$to`; null while there is no rate. */
    public function convert(int $amount, string $from, string $to): ?int
    {
        if ($from === $to || $amount === 0) {
            return $amount;
        }
        $rate = $this->between($from, $to);
        if (!$rate) {
            return null;
        }
        $units = $amount / self::minorUnits($from);
        $units = $rate['of'] === $from ? $units * $rate['rate'] : $units / $rate['rate'];

        return (int) round($units * self::minorUnits($to));
    }

    /** How the console stores money: hundredths, or whole units for a currency written without decimals. */
    public static function minorUnits(string $currency): int
    {
        return Currency::has($currency) && !(new Currency($currency))->getDecimalSeparator() ? 1 : 100;
    }
}

<?php

namespace App\Support;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Live exchange rates, always quoted as "units of a currency per 1 USD".
 *
 * The wallet is in dollars, so every conversion is a chance to lose money if the
 * rate is out of date. Rates are refreshed hourly (fx:refresh) from the open
 * market feed and, for naira, from Flutterwave's own conversion rate. Each kind of
 * conversion then leans against us by a small safety margin, so a move in the
 * market between refreshes never turns a sale into a loss:
 *
 *  - Top-ups (local money in, dollars credited): the highest rate seen, plus the margin.
 *  - Naira bills (dollars out, naira paid to the biller): the lowest rate seen, minus the margin.
 *  - Provider costs priced in rubles: the dearest dollar cost, plus the margin.
 *
 * If no live rate has ever been fetched, the configured fallback rates are used.
 */
class Fx
{
    private const CACHE_KEY = 'fx:rates:v1';
    private const FETCH_LOCK = 'fx:refresh:lock';
    private const STALE_HOURS = 36;

    /** Last-resort rates, only used until the first successful refresh. */
    private const FALLBACK = [
        'NGN' => 1600.0, 'GHS' => 15.4, 'KES' => 130.0,
        'ZAR' => 18.2,   'GBP' => 0.79, 'EUR' => 0.93, 'RUB' => 91.0,
    ];

    /** Sane bounds per currency; a feed value outside them is ignored. */
    private const BOUNDS = [
        'NGN' => [500, 6000], 'GHS' => [5, 60],    'KES' => [50, 400],
        'ZAR' => [8, 40],     'GBP' => [0.4, 1.5], 'EUR' => [0.5, 1.5], 'RUB' => [30, 300],
    ];

    public const TOPUP_CURRENCIES = ['NGN', 'GHS', 'KES', 'ZAR', 'GBP', 'EUR'];

    /** Safety margin as a fraction, e.g. 0.02 for 2%. */
    public static function margin(): float
    {
        $pct = (float) config('services.platform.fx_margin_percent', 2);
        return min(max($pct, 0), 15) / 100;
    }

    /** Local currency units that buy 1 wallet dollar on a top-up. */
    public static function topUpRate(string $currency): float
    {
        $currency = strtoupper($currency);
        if ($currency === 'USD') return 1.0;
        return self::highest($currency) * (1 + self::margin());
    }

    /** Naira one wallet dollar buys when paying a bill. */
    public static function billNgnPerUsd(): float
    {
        // Rounded so the app's price preview and the actual charge use the same number.
        return round(max(1.0, self::lowest('NGN') * (1 - self::margin())), 4);
    }

    /** Dollars a provider cost of one ruble is counted as. */
    public static function usdPerRub(): float
    {
        return (1 / self::lowest('RUB')) * (1 + self::margin());
    }

    /** What the app is using right now, for the admin dashboard and logs. */
    public static function snapshot(): array
    {
        $data = self::stored();
        return [
            'fetched_at'      => $data['at'] ?? null,
            'stale'           => self::isStale($data),
            'margin_percent'  => self::margin() * 100,
            'market_ngn'      => $data['market']['NGN'] ?? null,
            'flutterwave_ngn' => $data['flutterwave_ngn'] ?? null,
            'topup_ngn'       => round(self::topUpRate('NGN'), 2),
            'bill_ngn'        => round(self::billNgnPerUsd(), 2),
            'usd_per_rub'     => round(self::usdPerRub(), 6),
        ];
    }

    /**
     * Fetch fresh rates and store them. Keeps the last good rates if the feeds fail
     * or return something implausible. Returns the stored data.
     */
    public static function refresh(): array
    {
        $previous = self::stored();
        $market   = [];

        try {
            $res = Http::acceptJson()->timeout(15)->connectTimeout(5)
                ->get('https://open.er-api.com/v6/latest/USD');
            $json = $res->json();
            if ($res->successful() && ($json['result'] ?? '') === 'success') {
                foreach (self::BOUNDS as $cur => $_) {
                    $v = (float) ($json['rates'][$cur] ?? 0);
                    if (self::plausible($cur, $v, $previous['market'][$cur] ?? null)) {
                        $market[$cur] = $v;
                    }
                }
            } else {
                Log::warning('fx.market_feed_failed', ['status' => $res->status()]);
            }
        } catch (\Throwable $e) {
            Log::warning('fx.market_feed_failed', ['error' => $e->getMessage()]);
        }

        $flw = self::flutterwaveNgn();
        if ($flw !== null && ! self::plausible('NGN', $flw, $market['NGN'] ?? $previous['market']['NGN'] ?? null)) {
            $flw = null;
        }

        if ($market === [] && $flw === null) {
            Log::error('fx.refresh_failed_keeping_last', ['last' => $previous['at'] ?? null]);
            return $previous;
        }

        $data = [
            'market'          => array_merge($previous['market'] ?? [], $market),
            'flutterwave_ngn' => $flw ?? ($previous['flutterwave_ngn'] ?? null),
            'at'              => now()->toIso8601String(),
        ];
        Cache::forever(self::CACHE_KEY, $data);
        Log::info('fx.refreshed', ['ngn_market' => $data['market']['NGN'] ?? null, 'ngn_flutterwave' => $data['flutterwave_ngn']]);
        return $data;
    }

    // ─── internals ──────────────────────────────────────────────────────────

    /** Naira per dollar according to Flutterwave's own conversion quote. */
    private static function flutterwaveNgn(): ?float
    {
        $key = (string) config('services.flutterwave.secret_key');
        if ($key === '') return null;
        try {
            $base = rtrim((string) config('services.flutterwave.base_url', 'https://api.flutterwave.com/v3'), '/');
            $res  = Http::withToken($key)->acceptJson()->timeout(15)->connectTimeout(5)
                ->get($base.'/transfers/rates', ['amount' => 100, 'source_currency' => 'NGN', 'destination_currency' => 'USD']);
            $d = (array) ($res->json('data') ?? []);
            if (! $res->successful() || $d === []) return null;
            // Work it out from the two amounts so it doesn't matter which way round "rate" is quoted.
            $sides = [$d['source'] ?? [], $d['destination'] ?? []];
            $ngn = $usd = 0.0;
            foreach ($sides as $s) {
                $cur = strtoupper((string) ($s['currency'] ?? ''));
                if ($cur === 'NGN') $ngn = (float) ($s['amount'] ?? 0);
                if ($cur === 'USD') $usd = (float) ($s['amount'] ?? 0);
            }
            return $ngn > 0 && $usd > 0 ? $ngn / $usd : null;
        } catch (\Throwable $e) {
            Log::warning('fx.flutterwave_rate_failed', ['error' => $e->getMessage()]);
            return null;
        }
    }

    private static function plausible(string $cur, float $v, ?float $reference): bool
    {
        [$lo, $hi] = self::BOUNDS[$cur] ?? [0, INF];
        if ($v < $lo || $v > $hi) return false;
        // A jump of more than 25% from the last good value is more likely a bad feed than the market.
        if ($reference && abs($v - $reference) / $reference > 0.25) {
            Log::warning('fx.rate_jump_ignored', ['currency' => $cur, 'value' => $v, 'last' => $reference]);
            return false;
        }
        return true;
    }

    private static function stored(): array
    {
        try {
            $data = Cache::get(self::CACHE_KEY);
        } catch (\Throwable $e) {
            $data = null;
        }
        if (! is_array($data) || empty($data['market'])) {
            // Nothing fetched yet: try once (at most every 10 minutes), else use fallbacks.
            try {
                if (Cache::add(self::FETCH_LOCK, 1, 600)) {
                    $data = self::refresh();
                }
            } catch (\Throwable $e) {
                // fall through to fallbacks
            }
        }
        return is_array($data) ? $data : ['market' => [], 'at' => null];
    }

    /** Candidate rates for a currency: market feed, Flutterwave (naira), else fallback. */
    private static function candidates(string $cur): array
    {
        $data = self::stored();
        $c = [];
        if (! empty($data['market'][$cur])) $c[] = (float) $data['market'][$cur];
        if ($cur === 'NGN' && ! empty($data['flutterwave_ngn'])) $c[] = (float) $data['flutterwave_ngn'];
        if ($c === []) {
            $configured = $cur === 'NGN' ? (float) config('services.platform.ngn_usd_rate', 0) : 0;
            $c[] = $configured > 0 ? $configured : (self::FALLBACK[$cur] ?? throw new \InvalidArgumentException("No rate for {$cur}"));
        }
        return $c;
    }

    private static function highest(string $cur): float { return max(self::candidates($cur)); }
    private static function lowest(string $cur): float  { return min(self::candidates($cur)); }

    private static function isStale(array $data): bool
    {
        return empty($data['at']) || \Illuminate\Support\Carbon::parse($data['at'])->diffInHours(now()) > self::STALE_HOURS;
    }
}

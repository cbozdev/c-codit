<?php

namespace App\Services;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use RuntimeException;

/**
 * Flutterwave bill payments (airtime, data, electricity, cable TV), Nigeria.
 *
 * Billers and their items are read from Flutterwave's live catalog and cached,
 * instead of hard-coding biller codes (the old hard-coded codes pointed some
 * electricity payments at TV billers). Endpoints used:
 *   GET  /v3/bills/{category}/billers?country=NG    AIRTIME | MOBILEDATA | CABLEBILLS | UTILITYBILLS
 *   GET  /v3/billers/{biller_code}/items
 *   GET  /v3/bill-items/{item_code}/validate?code={biller_code}&customer=...
 *   POST /v3/billers/{biller_code}/items/{item_code}/payment
 *   GET  /v3/bills/{reference}
 */
class FlutterwaveBillsService
{
    private string $baseUrl = 'https://api.flutterwave.com/v3';
    private string $secretKey;
    private const CATALOG_TTL = 21600; // 6 hours

    /** Name fragments used to find each network / provider / disco in the catalog. */
    private const NETWORKS = [
        'MTN'     => ['mtn'],
        'Airtel'  => ['airtel'],
        'Glo'     => ['glo'],
        '9mobile' => ['9mobile', 'etisalat', 't2'],
    ];
    private const TV = [
        'DSTV'      => ['dstv'],
        'GOtv'      => ['gotv'],
        'Showmax'   => ['showmax'],
        'StarTimes' => ['startimes', 'star times'],
    ];
    private const DISCOS = [
        'EKEDC'  => ['eko'],
        'IKEDC'  => ['ikeja'],
        'AEDC'   => ['abuja'],
        'PHEDC'  => ['port harcourt', 'phed'],
        'EEDC'   => ['enugu'],
        'BEDC'   => ['benin'],
        'KEDCO'  => ['kano'],
        'IBEDC'  => ['ibadan'],
        'JED'    => ['jos'],
        'KAEDCO' => ['kaduna'],
        'YEDC'   => ['yola'],
    ];

    public function __construct()
    {
        $this->secretKey = (string) config('services.flutterwave.secret_key');
    }

    // ─── HTTP ────────────────────────────────────────────────────────────────

    private function client()
    {
        return Http::withToken($this->secretKey)->acceptJson()->timeout(45)->connectTimeout(10);
    }

    private function get(string $path, array $query = []): array
    {
        $res = $this->client()->get($this->baseUrl.$path, $query);
        if ($res->failed() || ($res->json('status') ?? '') !== 'success') {
            Log::channel('payments')->warning('flutterwave_bills.get_failed', [
                'path' => $path, 'status' => $res->status(), 'message' => $res->json('message'),
            ]);
            throw new RuntimeException($res->json('message') ?: 'Flutterwave returned HTTP '.$res->status());
        }
        return $res->json('data') ?? [];
    }

    // ─── Catalog ─────────────────────────────────────────────────────────────

    /** @return array<int, array{biller_code:string,name:string}> */
    public function billers(string $category): array
    {
        return Cache::remember("flw:billers:{$category}", self::CATALOG_TTL, function () use ($category) {
            $rows = $this->get("/bills/{$category}/billers", ['country' => 'NG']);
            return array_values(array_map(fn ($b) => [
                'biller_code' => (string) ($b['biller_code'] ?? ''),
                'name'        => (string) ($b['name'] ?? $b['short_name'] ?? ''),
                'short_name'  => (string) ($b['short_name'] ?? ''),
            ], array_filter($rows, fn ($b) => ! empty($b['biller_code']))));
        });
    }

    /** @return array<int, array<string,mixed>> */
    public function items(string $billerCode): array
    {
        return Cache::remember("flw:items:{$billerCode}", self::CATALOG_TTL, function () use ($billerCode) {
            return array_values(array_filter(
                $this->get("/billers/{$billerCode}/items"),
                fn ($i) => ! empty($i['item_code']),
            ));
        });
    }

    /** Billers in a category whose name contains any of the given fragments. */
    private function findBillers(string $category, array $needles): array
    {
        return array_values(array_filter($this->billers($category), function ($b) use ($needles) {
            $hay = strtolower($b['name'].' '.$b['short_name']);
            foreach ($needles as $n) {
                if (str_contains($hay, $n)) return true;
            }
            return false;
        }));
    }

    private function planRow(array $item): array
    {
        return [
            'item_code'   => (string) $item['item_code'],
            'biller_code' => (string) $item['biller_code'],
            'name'        => (string) ($item['short_name'] ?? $item['name'] ?? $item['item_code']),
            'amount'      => (int) round((float) ($item['amount'] ?? 0)),
            'fee'         => (int) round((float) ($item['fee'] ?? 0)),
        ];
    }

    /** Fixed-price plans for the given billers, sorted by price. */
    private function plansFor(array $billers): array
    {
        $plans = [];
        foreach ($billers as $b) {
            try {
                foreach ($this->items($b['biller_code']) as $item) {
                    if ((float) ($item['amount'] ?? 0) <= 0) continue; // variable-amount items are not plans
                    $plans[] = $this->planRow($item);
                }
            } catch (\Throwable $e) {
                Log::channel('payments')->warning('flutterwave_bills.items_failed', ['biller' => $b['biller_code'], 'error' => $e->getMessage()]);
            }
        }
        usort($plans, fn ($a, $b) => $a['amount'] <=> $b['amount']);
        return $plans;
    }

    public function getDataPlans(string $network): array
    {
        try {
            return $this->plansFor($this->findBillers('MOBILEDATA', self::NETWORKS[$network] ?? [strtolower($network)]));
        } catch (\Throwable $e) {
            Log::channel('payments')->error('flutterwave_bills.data_plans_failed', ['network' => $network, 'error' => $e->getMessage()]);
            return [];
        }
    }

    public function getTVPlans(string $provider): array
    {
        try {
            return $this->plansFor($this->findBillers('CABLEBILLS', self::TV[$provider] ?? [strtolower($provider)]));
        } catch (\Throwable $e) {
            Log::channel('payments')->error('flutterwave_bills.tv_plans_failed', ['provider' => $provider, 'error' => $e->getMessage()]);
            return [];
        }
    }

    /** The open-amount airtime item for a network. */
    private function airtimeItem(string $network): array
    {
        foreach ($this->findBillers('AIRTIME', self::NETWORKS[$network] ?? [strtolower($network)]) as $b) {
            $items = $this->items($b['biller_code']);
            foreach ($items as $i) {
                if (! empty($i['is_airtime'])) return $i;
            }
            if ($items) return $items[0];
        }
        throw new RuntimeException("Airtime for {$network} is not available right now.");
    }

    /** The prepaid or postpaid item for a distribution company. */
    private function electricityItem(string $disco, string $meterType): array
    {
        $needles = self::DISCOS[$disco] ?? [strtolower($disco)];
        $want = $meterType === 'postpaid' ? 'postpaid' : 'prepaid';
        $fallback = null;
        foreach ($this->findBillers('UTILITYBILLS', $needles) as $b) {
            foreach ($this->items($b['biller_code']) as $i) {
                $hay = strtolower(($i['name'] ?? '').' '.($i['short_name'] ?? '').' '.($i['biller_name'] ?? ''));
                if (str_contains($hay, $want)) return $i;
                $other = $want === 'prepaid' ? 'postpaid' : 'prepaid';
                if (! str_contains($hay, $other)) $fallback ??= $i;
            }
        }
        if ($fallback) return $fallback;
        throw new RuntimeException("{$disco} {$want} meters are not available right now.");
    }

    /** Look up a plan's biller from the cached catalog when the client did not send it. */
    private function billerForItem(string $itemCode, string $category): string
    {
        foreach ($this->billers($category) as $b) {
            foreach ($this->items($b['biller_code']) as $i) {
                if ($i['item_code'] === $itemCode) return $b['biller_code'];
            }
        }
        throw new RuntimeException('That plan is no longer offered. Please pick another.');
    }

    // ─── Validation ──────────────────────────────────────────────────────────

    public function validateCustomer(string $itemCode, string $billerCode, string $customerId): array
    {
        return $this->get("/bill-items/{$itemCode}/validate", ['code' => $billerCode, 'customer' => $customerId]);
    }

    public function validateMeter(string $meterNumber, string $disco, string $meterType = 'prepaid'): array
    {
        $item = $this->electricityItem($disco, $meterType);
        return $this->validateCustomer($item['item_code'], $item['biller_code'], $meterNumber);
    }

    public function validateSmartcard(string $smartcardNumber, string $itemCode, ?string $billerCode = null): array
    {
        $billerCode = $billerCode ?: $this->billerForItem($itemCode, 'CABLEBILLS');
        return $this->validateCustomer($itemCode, $billerCode, $smartcardNumber);
    }

    // ─── Payments ────────────────────────────────────────────────────────────

    /**
     * Pay a bill. If the call fails in a way that leaves the outcome unknown
     * (timeout, 5xx), the payment status is checked before giving up, so a bill
     * that actually went through is never refunded to the customer.
     */
    private function pay(string $billerCode, string $itemCode, string $customer, float $amount, string $reference, bool $waitForToken = false): array
    {
        $body = ['country' => 'NG', 'customer_id' => $customer, 'amount' => (int) round($amount), 'reference' => $reference];
        Log::channel('payments')->info('flutterwave_bills.pay', ['biller' => $billerCode, 'item' => $itemCode, 'amount' => $body['amount'], 'reference' => $reference]);

        try {
            $res = $this->client()->post("{$this->baseUrl}/billers/{$billerCode}/items/{$itemCode}/payment", $body);
        } catch (ConnectionException $e) {
            return $this->resolveUnknown($reference, $e->getMessage());
        }

        $json = $res->json() ?? [];
        Log::channel('payments')->info('flutterwave_bills.pay_response', ['reference' => $reference, 'http' => $res->status(), 'status' => $json['status'] ?? null, 'message' => $json['message'] ?? null]);

        if ($res->serverError()) {
            return $this->resolveUnknown($reference, 'HTTP '.$res->status());
        }
        if ($res->failed() || ($json['status'] ?? '') !== 'success') {
            $why = (string) ($json['message'] ?? 'The biller declined this payment.');
            // Our Flutterwave balance is too low: tell the owner, not the customer.
            if (preg_match('/insufficient|balance|fund/i', $why)) {
                Log::channel('payments')->critical('flutterwave_bills.low_balance', ['reference' => $reference, 'amount' => $body['amount'], 'message' => $why]);
                throw new RuntimeException('Flutterwave Bills failed: This amount cannot be paid right now. Your wallet has been refunded. Try a smaller amount or try again later.');
            }
            // Prefix lets the controller show the biller's own reason to the customer.
            throw new RuntimeException('Flutterwave Bills failed: '.$why);
        }

        $data = $json['data'] ?? [];
        // Electricity tokens often arrive a moment after the payment; ask once or twice.
        // Only electricity has a token: airtime, data and TV must not wait.
        if ($waitForToken && empty($data['recharge_token'])) {
            $data = array_merge($data, $this->tokenFromStatus($reference) ?? []);
        }
        return $data;
    }

    /**
     * The payment call timed out or got a 5xx, so it may or may not have gone through.
     * Never report "not paid" from this alone: a record can show up later.
     */
    private function resolveUnknown(string $reference, string $why): array
    {
        sleep(3);
        $status = $this->status($reference);
        if ($status !== null) {
            if ($this->isFailedRecord($status)) {
                throw new RuntimeException('The biller declined this payment.');
            }
            Log::channel('payments')->warning('flutterwave_bills.recovered_after_error', ['reference' => $reference, 'error' => $why]);
            return $status;
        }
        Log::channel('payments')->warning('flutterwave_bills.unconfirmed', ['reference' => $reference, 'error' => $why]);
        throw new BillPaymentUnconfirmedException('Your payment is being confirmed with the biller. This can take a few minutes.');
    }

    /**
     * Flutterwave's bill status has no documented status field: a record means the
     * payment exists. If a status field is present and says it failed, respect it.
     */
    public function isFailedRecord(array $record): bool
    {
        $st = strtolower((string) ($record['status'] ?? $record['tx_status'] ?? ''));
        return in_array($st, ['failed', 'error', 'cancelled', 'reversed'], true);
    }

    /** Payment record from Flutterwave, or null if none exists for this reference. */
    public function status(string $reference): ?array
    {
        try {
            $res = $this->client()->get("{$this->baseUrl}/bills/{$reference}", ['verbose' => 1]);
            if ($res->successful() && ($res->json('status') ?? '') === 'success' && $res->json('data')) {
                return $res->json('data');
            }
        } catch (\Throwable $e) {
            Log::channel('payments')->warning('flutterwave_bills.status_failed', ['reference' => $reference, 'error' => $e->getMessage()]);
        }
        return null;
    }

    private function tokenFromStatus(string $reference): ?array
    {
        foreach ([2, 4] as $wait) {
            sleep($wait);
            $s = $this->status($reference);
            $token = $s['extra']['token'] ?? $s['recharge_token'] ?? (is_string($s['extra'] ?? null) ? $s['extra'] : null);
            if ($token) {
                return ['recharge_token' => $token, 'units' => $s['extra']['units'] ?? $s['units'] ?? null];
            }
        }
        return null;
    }

    public function buyAirtime(string $phone, string $network, float $amount, string $txRef): array
    {
        $item = $this->airtimeItem($network);
        return $this->pay($item['biller_code'], $item['item_code'], $this->normaliseNigerianPhone($phone), $amount, $txRef);
    }

    public function buyData(string $phone, string $network, string $itemCode, string $billerCode, float $amount, string $txRef): array
    {
        if ($itemCode === '') {
            throw new RuntimeException('Please pick a data plan and try again.');
        }
        $billerCode = $billerCode ?: $this->billerForItem($itemCode, 'MOBILEDATA');
        return $this->pay($billerCode, $itemCode, $this->normaliseNigerianPhone($phone), $amount, $txRef);
    }

    public function payElectricity(string $meterNumber, string $disco, string $meterType, float $amount, string $txRef): array
    {
        $item = $this->electricityItem($disco, $meterType);
        return $this->pay($item['biller_code'], $item['item_code'], $meterNumber, $amount, $txRef, waitForToken: true);
    }

    public function payTV(string $smartcardNumber, string $provider, string $itemCode, string $billerCode, float $amount, string $txRef): array
    {
        if ($itemCode === '') {
            throw new RuntimeException('Please pick a TV plan and try again.');
        }
        $billerCode = $billerCode ?: $this->billerForItem($itemCode, 'CABLEBILLS');
        return $this->pay($billerCode, $itemCode, $smartcardNumber, $amount, $txRef);
    }

    /**
     * The catalog price of a fixed-price plan, so the customer is charged what the
     * biller charges and not an amount sent from the browser.
     */
    public function planAmount(string $itemCode, string $billerCode): ?int
    {
        foreach ($this->items($billerCode) as $i) {
            if ($i['item_code'] === $itemCode) {
                $amt = (int) round((float) ($i['amount'] ?? 0));
                return $amt > 0 ? $amt : null;
            }
        }
        return null;
    }

    // ─── Helpers ─────────────────────────────────────────────────────────────

    /** 08012345678 · 8012345678 · +2348012345678 · 2348012345678 → 08012345678 */
    private function normaliseNigerianPhone(string $phone): string
    {
        $phone = preg_replace('/\D/', '', $phone);
        if (str_starts_with($phone, '234') && strlen($phone) === 13) return '0'.substr($phone, 3);
        if (strlen($phone) === 10 && ! str_starts_with($phone, '0')) return '0'.$phone;
        return $phone;
    }
}

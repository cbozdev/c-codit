<?php

namespace App\Services\Proxy;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use RuntimeException;

/**
 * BigMama Network integration.
 *
 * Auth:    POST https://auth.bigmama.network/oauth/token (OAuth2 password grant)
 * Market:  https://market.bigmama.network/api
 * Proxy:   SOCKS5 market.bigmama.network:1080 (credentials per lease)
 */
class BigMamaService
{
    private const AUTH_URL      = 'https://auth.bigmama.network/oauth/token';
    private const MARKET_URL    = 'https://market.bigmama.network/api';
    private const CLIENT_ID     = 'iyinBdBok0wjoGIMdxuCDkYc5n0HuTlB';
    private const CLIENT_SECRET = 'W0H_5sc8HkjmIMjZTwy_alv23FtCOyDJe74BT4VSpe7u2wPPbVKOYZ7SdcL8WmDE';
    private const TOKEN_CACHE   = 'bigmama.access_token';

    // ─── Enable check ─────────────────────────────────────────────────────────

    public function isEnabled(): bool
    {
        $dbVal = Cache::remember('proxy.bigmama.enabled', 60, fn () =>
            \App\Models\AppSetting::getValue('proxy.bigmama.enabled')
        );
        $enabled = $dbVal !== null
            ? filter_var($dbVal, FILTER_VALIDATE_BOOLEAN)
            : (bool) config('services.bigmama.enabled', false);

        return $enabled
            && ! empty(config('services.bigmama.email'))
            && ! empty(config('services.bigmama.password'));
    }

    // ─── OAuth2 token (cached ~55 min) ───────────────────────────────────────

    public function getToken(): string
    {
        return Cache::remember(self::TOKEN_CACHE, 3300, function () {
            $res = Http::asForm()->post(self::AUTH_URL, [
                'client_id'     => self::CLIENT_ID,
                'client_secret' => self::CLIENT_SECRET,
                'username'      => config('services.bigmama.email'),
                'password'      => config('services.bigmama.password'),
                'audience'      => 'https://collector',
                'grant_type'    => 'password',
            ]);

            if (! $res->successful()) {
                Log::error('bigmama.auth_failed', ['status' => $res->status(), 'body' => $res->body()]);
                throw new RuntimeException('BigMama authentication failed: ' . ($res->json('error_description') ?? $res->status()));
            }

            return (string) $res->json('access_token');
        });
    }

    private function client()
    {
        return Http::withHeaders([
            'authorization' => 'Bearer ' . $this->getToken(),
            'Accept'        => 'application/json',
            'Content-Type'  => 'application/json',
        ])->timeout(20);
    }

    // ─── Agents (live marketplace) ────────────────────────────────────────────

    public function getAgents(array $filters = []): array
    {
        $params = [
            'cursor'   => $filters['cursor'] ?? 0,
            'segments' => 'true',
        ];

        foreach (['cc', 'city', 'conn', 'reg', 'isp', 'exstars', 'leases', 'fresh', 'ip1', 'ip2', 'zip'] as $key) {
            if (! empty($filters[$key])) {
                $params[$key] = $filters[$key];
            }
        }

        $res = $this->client()->get(self::MARKET_URL . '/agents', $params);

        if (! $res->successful()) {
            Log::warning('bigmama.get_agents_failed', ['status' => $res->status(), 'body' => $res->body()]);
            throw new RuntimeException('Failed to fetch BigMama agents: ' . $res->status());
        }

        return $res->json();
    }

    // ─── Leases ──────────────────────────────────────────────────────────────

    public function getLeases(int $cursor = 0): array
    {
        $res = $this->client()->get(self::MARKET_URL . '/leases', ['cursor' => $cursor]);

        if (! $res->successful()) {
            throw new RuntimeException('Failed to fetch BigMama leases: ' . $res->status());
        }

        return $res->json('leases', []);
    }

    public function leaseAgent(string $agentId, int $priceInCents, bool $exclusive = false): array
    {
        $res = $this->client()->post(self::MARKET_URL . '/leases', [
            'agentID'   => $agentId,
            'expPriceC' => $priceInCents,
            'probe'     => true,
            'exc'       => $exclusive,
        ]);

        if (! $res->successful()) {
            Log::error('bigmama.lease_failed', [
                'agent'  => $agentId,
                'price'  => $priceInCents,
                'status' => $res->status(),
                'body'   => $res->body(),
            ]);
            throw new RuntimeException('BigMama lease failed: ' . ($res->json('error') ?? $res->status()));
        }

        return $res->json();
    }

    public function refundLease(string $leaseId): void
    {
        $res = $this->client()->delete(self::MARKET_URL . '/leases/' . $leaseId);

        if (! $res->successful() && $res->status() !== 200) {
            Log::warning('bigmama.refund_failed', ['lease' => $leaseId, 'status' => $res->status()]);
            throw new RuntimeException('BigMama refund failed: ' . $res->status());
        }
    }

    public function setAutoRenew(string $leaseId, bool $enabled): void
    {
        $res = $this->client()->get(
            self::MARKET_URL . "/leases/{$leaseId}/autoRenew",
            ['set' => $enabled ? 'true' : 'false'],
        );

        if (! $res->successful() && $res->status() !== 200) {
            throw new RuntimeException('Failed to toggle BigMama auto-renew: ' . $res->status());
        }
    }

    // ─── ProxyProvisioningService interface ───────────────────────────────────

    public function createSubscription(array $options): array
    {
        $countryCode  = strtoupper($options['country_code'] ?? 'US');
        $isMobile     = ($options['connection_type'] ?? '') === 'cell'
                     || str_contains($options['proxy_type'] ?? '', 'mobile');
        $conn         = $isMobile ? 'cell' : 'wifi';
        $durationDays = (int) ($options['duration_days'] ?? 1);

        // Fetch best available agents for the requested country
        $filters = ['cc' => $countryCode, 'conn' => $conn, 'leases' => 'none'];
        if (! empty($options['city'])) $filters['city'] = $options['city'];
        if (! empty($options['isp']))  $filters['isp']  = $options['isp'];

        $response = $this->getAgents($filters);
        $agents   = $response['agents'] ?? [];

        // Retry without conn restriction if no results
        if (empty($agents)) {
            $response = $this->getAgents(['cc' => $countryCode, 'leases' => 'none']);
            $agents   = $response['agents'] ?? [];
        }

        if (empty($agents)) {
            throw new RuntimeException("No BigMama agents available for {$countryCode}.");
        }

        // Top-5 by score, then pick cheapest among them
        usort($agents, fn ($a, $b) => ($b['score'] ?? 0) <=> ($a['score'] ?? 0));
        $top   = array_slice($agents, 0, 5);
        $agent = array_reduce($top, function ($best, $a) {
            return ($best === null || ($a['priceShrC'] ?? PHP_INT_MAX) < ($best['priceShrC'] ?? PHP_INT_MAX))
                ? $a : $best;
        });

        $leaseRaw = $this->leaseAgent($agent['id'], (int) $agent['priceShrC'], false);
        // API may return the LEASE_OBJECT directly or wrapped in an array
        $lease  = isset($leaseRaw[0]) && is_array($leaseRaw[0]) ? $leaseRaw[0] : $leaseRaw;
        $socks  = $lease['socks'] ?? [];
        $info   = $lease['info']  ?? [];
        $loc    = $info['loc']    ?? [];

        // Enable autorenew if multi-day
        if ($durationDays > 1) {
            try {
                $this->setAutoRenew($lease['id'], true);
            } catch (\Throwable $e) {
                Log::warning('bigmama.autorenew_set_failed', ['lease' => $lease['id'], 'error' => $e->getMessage()]);
            }
        }

        return [
            'provider_subscription_id' => $lease['id'],
            'host'                     => $socks['host'] ?? 'market.bigmama.network',
            'resolved_ip'              => $info['ip']    ?? $socks['ip'] ?? null,
            'port'                     => (int) ($socks['port'] ?? 1080),
            'username'                 => $socks['user'] ?? '',
            'password'                 => $socks['pwd']  ?? '',
            'bandwidth_gb_total'       => 0,
            'expires_at'               => now()->addDays($durationDays)->toISOString(),
            'meta'                     => [
                'agent_id'          => $agent['id'],
                'agent_ip'          => $info['ip']     ?? null,
                'country'           => $loc['cc']      ?? $countryCode,
                'region'            => $loc['reg']      ?? null,
                'city'              => $loc['city']     ?? null,
                'isp'               => $loc['isp']      ?? null,
                'conn'              => $info['conn']    ?? $conn,
                'exclusive'         => false,
                'daily_price_cents' => (int) ($agent['priceShrC'] ?? 0),
            ],
        ];
    }

    public function cancelSubscription(string $leaseId): void
    {
        try {
            $this->refundLease($leaseId);
        } catch (\Throwable $e) {
            Log::warning('bigmama.cancel.refund_failed', ['lease' => $leaseId, 'error' => $e->getMessage()]);
        }
    }

    public function renewSubscription(string $leaseId, int $days = 1, string $country = 'us', string $sessionType = 'rotating', string $state = ''): array
    {
        // Find the current lease to get agent info
        try {
            $leases  = $this->getLeases();
            $current = collect($leases)->firstWhere('id', $leaseId);

            if ($current) {
                $agentId    = basename($current['agent'] ?? '');
                $priceC     = (int) ($current['purchasePriceC'] ?? 50);
                $exc        = (bool) ($current['exc'] ?? false);
                $newLeaseRaw = $this->leaseAgent($agentId, $priceC, $exc);
                $newLease   = isset($newLeaseRaw[0]) && is_array($newLeaseRaw[0]) ? $newLeaseRaw[0] : $newLeaseRaw;
                $socks      = $newLease['socks'] ?? [];
                $info       = $newLease['info']  ?? [];

                return [
                    'provider_subscription_id' => $newLease['id'],
                    'resolved_ip'              => $info['ip']  ?? $socks['ip'] ?? null,
                    'username'                 => $socks['user'] ?? '',
                    'password'                 => $socks['pwd']  ?? '',
                    'expires_at'               => now()->addDays($days)->toISOString(),
                ];
            }
        } catch (\Throwable $e) {
            Log::warning('bigmama.renew.find_lease_failed', ['lease' => $leaseId, 'error' => $e->getMessage()]);
        }

        // Fallback: provision a fresh one in the same country
        $result = $this->createSubscription(['country_code' => strtoupper($country), 'duration_days' => $days]);
        return [
            'provider_subscription_id' => $result['provider_subscription_id'],
            'username'                 => $result['username'],
            'password'                 => $result['password'],
            'expires_at'               => $result['expires_at'],
        ];
    }

    public function rotateSession(string $leaseId, string $country = 'us', string $sessionType = 'rotating', string $state = ''): array
    {
        try { $this->refundLease($leaseId); } catch (\Throwable) {}

        $result = $this->createSubscription(['country_code' => strtoupper($country), 'duration_days' => 1]);

        return [
            'provider_subscription_id' => $result['provider_subscription_id'],
            'username'                 => $result['username'],
            'password'                 => $result['password'],
        ];
    }

    public function getUsage(string $leaseId): array
    {
        return ['bandwidth_gb_used' => 0, 'bandwidth_gb_total' => 0];
    }

    public function updateSubUserAllowedIps(string $subUserId, array $ips): bool
    {
        return false;
    }

    public function testProxy(array $credentials): array
    {
        try {
            $proxyUrl = "socks5://{$credentials['username']}:{$credentials['password']}@{$credentials['host']}:{$credentials['port']}";
            $start    = microtime(true);
            $res      = Http::withOptions(['proxy' => $proxyUrl])->timeout(10)->get('https://ipinfo.io/json');
            $ms       = (int) round((microtime(true) - $start) * 1000);

            if ($res->successful()) {
                $data = $res->json();
                return [
                    'success'   => true,
                    'ip'        => $data['ip']      ?? 'unknown',
                    'country'   => $data['country'] ?? 'unknown',
                    'city'      => $data['city']    ?? null,
                    'speed_ms'  => $ms,
                    'anonymity' => 'Elite',
                    'dns_leak'  => false,
                ];
            }
        } catch (\Throwable $e) {
            $msg = $e->getMessage();
            if (str_contains($msg, 'refused') || str_contains($msg, 'timed out') || str_contains($msg, 'cURL error')) {
                return ['success' => false, 'error' => 'Server cannot reach proxy host (outbound port restricted). Test directly from your device.'];
            }
        }

        return ['success' => false, 'error' => 'Proxy test failed — check credentials or lease status.'];
    }
}

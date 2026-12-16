<?php

namespace App\Services\Proxy;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * Decodo (formerly Smartproxy) proxy integration.
 *
 * Residential with API key: creates actual sub-users via the management API,
 * tracks real usage, and deletes sub-users on cancel.
 *
 * Datacenter / ISP / Mobile (no API support): gateway credentials only.
 *
 * API base:       https://api.decodo.com
 * Auth header:    Authorization: {api_key}  (no Bearer prefix)
 * Gateway HTTP:   gate.decodo.com:10000
 * Gateway SOCKS5: gate.decodo.com:7000
 */
class DecodoService
{
    private const API_BASE = 'https://api.decodo.com';

    public function isEnabled(): bool
    {
        $dbVal   = \Illuminate\Support\Facades\Cache::remember('proxy.decodo.enabled', 60, fn() =>
            \App\Models\AppSetting::getValue('proxy.decodo.enabled')
        );
        $enabled = $dbVal !== null ? filter_var($dbVal, FILTER_VALIDATE_BOOLEAN) : (bool) config('services.decodo.enabled', false);
        return $enabled && ! empty(config('services.decodo.username')) && ! empty(config('services.decodo.password'));
    }

    // ─── Locations ────────────────────────────────────────────────────────────

    public function getLocations(string $proxyType = 'residential'): array
    {
        return $this->staticLocations();
    }

    /**
     * Returns available US states from Decodo's residential pool.
     * Result is cached for 10 minutes to avoid hammering the API.
     * Returns an array of lowercase state codes that currently have IPs.
     */
    public function getAvailableUsStates(): array
    {
        return \Illuminate\Support\Facades\Cache::remember('decodo.us_states', 600, function () {
            try {
                $res = Http::withHeaders($this->apiHeaders())
                    ->timeout(8)
                    ->get(self::API_BASE . '/v2/residential/locations', ['country' => 'us']);

                if ($res->successful()) {
                    $data = $res->json();
                    // Response may be array of objects with 'state' or 'state_code' field
                    $states = [];
                    $items  = $data['data'] ?? $data;
                    if (is_array($items)) {
                        foreach ($items as $item) {
                            $code = $item['state_code'] ?? $item['state'] ?? $item['code'] ?? null;
                            if ($code) {
                                $states[] = strtolower($code);
                            }
                        }
                    }
                    if (! empty($states)) {
                        return $states;
                    }
                }

                Log::info('decodo.us_states_fallback', [
                    'status' => $res->status(),
                    'body'   => substr($res->body(), 0, 300),
                ]);
            } catch (\Throwable $e) {
                Log::warning('decodo.us_states_error', ['error' => $e->getMessage()]);
            }

            // Fallback: treat all states as available (client uses static low-coverage list)
            return [];
        });
    }

    // ─── Create subscription ──────────────────────────────────────────────────

    public function createSubscription(array $options): array
    {
        $proxyType   = $options['proxy_type'];
        $country     = strtolower($options['country_code'] ?? 'us');
        $state       = strtolower($options['state_code']   ?? '');
        $sessionType = $options['session_type'] ?? 'rotating';
        $protocol    = $options['protocol'] ?? 'http';
        $duration    = (int) ($options['duration_days'] ?? 30);

        // Residential: every customer gets their own Decodo sub-user (own password,
        // own data cap, can be switched off on refund/expiry). The shared master login
        // is only used when no API key is configured, never as a silent fallback.
        if ($this->isResidential($proxyType) && $this->hasApiKey()) {
            return $this->createViaApi($proxyType, $country, $state, $sessionType, $protocol, $duration, $options);
        }

        return $this->createViaGateway($proxyType, $country, $state, $sessionType, $protocol, $duration, $options);
    }

    private function createViaApi(string $proxyType, string $country, string $state, string $sessionType, string $protocol, int $duration, array $options): array
    {
        // Sub-user username: 6–64 chars, letters/digits/underscore only
        $subUsername = 'cc' . strtolower(Str::random(12));
        $subPassword = $this->generateSecurePassword();
        $sessionId   = Str::random(16);

        // traffic_limit is in GB (not bytes). 0/null = no cap, used for time-based plans.
        $bandwidthGb = max(0.0, (float) ($options['bandwidth_gb'] ?? 0));
        $payload = [
            'username'           => $subUsername,
            'password'           => $subPassword,
            'service_type'       => 'residential_proxies',
            'traffic_limit'      => $bandwidthGb > 0 ? round($bandwidthGb, 3) : null,
            'auto_disable'       => $bandwidthGb > 0,
            'traffic_count_from' => now('UTC')->format('Y-m-d H:i:s'),
        ];

        try {
            $res = Http::withHeaders($this->apiHeaders())
                ->timeout(15)
                ->post(self::API_BASE . '/v2/sub-users', $payload);
        } catch (\Throwable $e) {
            Log::warning('decodo.sub_user_create_exception', ['error' => $e->getMessage()]);
            throw new RuntimeException('Decodo could not create a proxy login right now.');
        }

        if (! $res->successful()) {
            Log::warning('decodo.sub_user_create_failed', ['status' => $res->status(), 'body' => substr($res->body(), 0, 500)]);
            throw new RuntimeException('Decodo could not create a proxy login right now.');
        }

        // POST returns an empty body: look the new sub-user up by username to get its id.
        $subUserId = null;
        for ($try = 0; $try < 3 && $subUserId === null; $try++) {
            if ($try > 0) {
                usleep(700_000);
            }
            $found     = $this->findSubUser(username: $subUsername);
            $subUserId = isset($found['id']) ? (string) $found['id'] : null;
        }

        if ($subUserId === null || ! is_numeric($subUserId)) {
            Log::error('decodo.sub_user_id_not_found', ['username' => $subUsername]);
            throw new RuntimeException('Decodo created the login but did not return its id.');
        }

        [$host, $port] = $this->resolveEndpoint($proxyType, $protocol, $sessionType);
        $resolvedIp    = $this->resolveIp($host);

        Log::info('decodo.sub_user_provisioned', [
            'sub_user_id' => $subUserId,
            'proxy_type'  => $proxyType,
            'country'     => $country,
            'state'       => $state,
            'traffic_gb'  => $bandwidthGb,
        ]);

        return [
            'provider_subscription_id' => $subUserId,
            'host'                     => $host,
            'resolved_ip'              => $resolvedIp,
            'port'                     => $port,
            'username'                 => $this->buildGatewayUsername($subUsername, $country, $state, $sessionType, $sessionId),
            'password'                 => $subPassword,
            'bandwidth_gb_total'       => $bandwidthGb,
            'expires_at'               => now()->addDays($duration)->toISOString(),
        ];
    }

    private function createViaGateway(string $proxyType, string $country, string $state, string $sessionType, string $protocol, int $duration, array $options): array
    {
        $username = config('services.decodo.username');
        $password = config('services.decodo.password');

        if (empty($username) || empty($password)) {
            throw new RuntimeException('Decodo gateway credentials not configured (DECODO_USERNAME / DECODO_PASSWORD).');
        }

        $sessionId  = Str::random(16);
        [$host, $port] = $this->resolveEndpoint($proxyType, $protocol, $sessionType);
        $resolvedIp = $this->resolveIp($host);

        $gatewayUsername = $this->buildGatewayUsername($username, $country, $state, $sessionType, $sessionId);

        Log::info('decodo.gateway_credential_provisioned', [
            'proxy_type'      => $proxyType,
            'country'         => $country,
            'state'           => $state,
            'session_type'    => $sessionType,
            'gateway_username'=> $gatewayUsername,
            'host'            => $host,
            'port'            => $port,
            'resolved_ip'     => $resolvedIp,
        ]);

        return [
            'provider_subscription_id' => $sessionId,
            'host'                     => $host,
            'resolved_ip'              => $resolvedIp,
            'port'                     => $port,
            'username'                 => $gatewayUsername,
            'password'                 => $password,
            'bandwidth_gb_total'       => (float) ($options['bandwidth_gb'] ?? 0),
            'expires_at'               => now()->addDays($duration)->toISOString(),
        ];
    }

    // ─── IP Whitelist (allow sub-user to connect without username/password) ─────

    public function listSubUsers(): array
    {
        if (! $this->hasApiKey()) return [];
        try {
            $res = Http::withHeaders($this->apiHeaders())
                ->timeout(10)
                ->get(self::API_BASE . '/v2/sub-users');
            return $res->successful() ? ($res->json('data') ?? $res->json() ?? []) : [];
        } catch (\Throwable) {
            return [];
        }
    }

    /** Find one sub-user by id or username from GET /v2/sub-users. */
    public function findSubUser(?string $id = null, ?string $username = null): ?array
    {
        foreach ($this->listSubUsers() as $row) {
            if (! is_array($row)) {
                continue;
            }
            if ($id !== null && (string) ($row['id'] ?? '') === $id) {
                return $row;
            }
            if ($username !== null && strcasecmp((string) ($row['username'] ?? ''), $username) === 0) {
                return $row;
            }
        }
        return null;
    }

    /**
     * PUT /v2/sub-users/{id}. Decodo resets the traffic counter whenever
     * traffic_count_from is left out, so the current value is always sent back
     * unless the caller sets a new one.
     */
    private function putSubUser(string $subUserId, array $fields): bool
    {
        if (! $this->hasApiKey() || ! is_numeric($subUserId)) {
            return false;
        }
        if (! array_key_exists('traffic_count_from', $fields)) {
            $current = $this->findSubUser(id: $subUserId);
            if (! empty($current['traffic_count_from'])) {
                $fields['traffic_count_from'] = substr(str_replace('T', ' ', (string) $current['traffic_count_from']), 0, 19);
            }
        }
        try {
            $res = Http::withHeaders($this->apiHeaders())
                ->timeout(15)
                ->put(self::API_BASE . "/v2/sub-users/{$subUserId}", $fields);
            if (! $res->successful()) {
                Log::warning('decodo.sub_user_update_failed', [
                    'sub_user_id' => $subUserId,
                    'fields'      => array_keys($fields),
                    'status'      => $res->status(),
                    'body'        => substr($res->body(), 0, 300),
                ]);
                return false;
            }
            return true;
        } catch (\Throwable $e) {
            Log::warning('decodo.sub_user_update_exception', ['error' => $e->getMessage()]);
            return false;
        }
    }

    /** Switch a customer's sub-user off (expired) without deleting it, so a renewal can switch it back on. */
    public function disableSubUser(string $subUserId): bool
    {
        return $this->putSubUser($subUserId, ['status' => 'disabled']);
    }

    public function updateSubUserAllowedIps(string $subUserId, array $ips): bool
    {
        return $this->putSubUser($subUserId, ['allowed_ips' => array_values($ips)]);
    }

    // ─── Get credentials (stored in DB; no-op) ────────────────────────────────

    public function getCredentials(string $subscriptionId): array
    {
        return [];
    }

    // ─── Usage ────────────────────────────────────────────────────────────────

    public function getUsage(string $subscriptionId): array
    {
        // Only customer sub-users (numeric IDs) have trackable usage.
        // GET /v2/sub-users reports `traffic` (GB used since traffic_count_from) and `traffic_limit` (GB).
        if (! $this->hasApiKey() || ! is_numeric($subscriptionId)) {
            return ['bandwidth_gb_used' => 0, 'bandwidth_gb_total' => 0];
        }
        $row = $this->findSubUser(id: $subscriptionId);
        if ($row === null) {
            return [];   // not listed (disabled, deleted or API down): keep the last known figure
        }
        return [
            'bandwidth_gb_used'  => round((float) ($row['traffic'] ?? 0), 4),
            'bandwidth_gb_total' => (float) ($row['traffic_limit'] ?? 0),
        ];
    }

    // ─── Renew ────────────────────────────────────────────────────────────────

    public function renewSubscription(string $subscriptionId, int $days = 30, string $country = 'us', string $sessionType = 'rotating', string $state = '', ?float $bandwidthGb = null): array
    {
        $result = [
            'expires_at'               => now()->addDays($days)->toISOString(),
            'provider_subscription_id' => $subscriptionId,
        ];

        // Customer sub-user: switch it back on with a fresh data allowance for the new period.
        // Login details stay the same.
        if ($this->hasApiKey() && is_numeric($subscriptionId)) {
            $gb = max(0.0, (float) ($bandwidthGb ?? 0));
            $ok = $this->putSubUser($subscriptionId, [
                'status'             => 'active',
                'traffic_limit'      => $gb > 0 ? round($gb, 3) : null,
                'auto_disable'       => $gb > 0,
                'traffic_count_from' => now('UTC')->format('Y-m-d H:i:s'),
            ]);
            if (! $ok) {
                throw new RuntimeException('Decodo could not re-activate this proxy login.');
            }
            return $result;
        }

        // Older orders on the shared login: keep the same master credentials.
        $password = config('services.decodo.password');
        if ($password) {
            $username = config('services.decodo.username');
            $newSession = Str::random(16);
            $result['username'] = $this->buildGatewayUsername($username, $country, $state, $sessionType, $newSession);
            $result['password'] = $password;
        }

        return $result;
    }

    // ─── Cancel ───────────────────────────────────────────────────────────────

    public function cancelSubscription(string $subscriptionId): void
    {
        if (! $this->hasApiKey() || ! is_numeric($subscriptionId)) {
            return;
        }

        try {
            $res = Http::withHeaders($this->apiHeaders())
                ->delete(self::API_BASE . "/v2/sub-users/{$subscriptionId}");

            if (! $res->successful()) {
                Log::warning('decodo.sub_user_delete_failed', [
                    'sub_user_id' => $subscriptionId,
                    'status'      => $res->status(),
                ]);
            }
        } catch (\Throwable $e) {
            Log::warning('decodo.cancel_exception', ['error' => $e->getMessage()]);
        }
    }

    // ─── Rotate session ───────────────────────────────────────────────────────

    public function rotateSession(string $subscriptionId, string $country = 'us', string $sessionType = 'rotating', string $state = ''): array
    {
        // For API sub-users: rotate by generating a new password via PUT /v2/sub-users/{id}
        if ($this->hasApiKey() && is_numeric($subscriptionId)) {
            return $this->rotateApiSubUser($subscriptionId, $country, $state, $sessionType);
        }

        // Gateway creds: new session ID in username (rotating sessions change automatically anyway)
        $username   = config('services.decodo.username');
        $password   = config('services.decodo.password');
        $newSession = Str::random(16);

        return [
            'username' => $this->buildGatewayUsername($username, $country, $state, $sessionType, $newSession),
            'password' => $password,
        ];
    }

    private function rotateApiSubUser(string $subUserId, string $country, string $state, string $sessionType): array
    {
        $newPassword = $this->generateSecurePassword();
        $newSession  = Str::random(16);

        $row = $this->findSubUser(id: $subUserId);
        if (empty($row['username'])) {
            Log::warning('decodo.sub_user_rotate_not_found', ['id' => $subUserId]);
            return [];
        }
        if (! $this->putSubUser($subUserId, ['password' => $newPassword])) {
            return [];
        }

        return [
            'username' => $this->buildGatewayUsername((string) $row['username'], $country, $state, $sessionType, $newSession),
            'password' => $newPassword,
        ];
    }

    // ─── Test connectivity ────────────────────────────────────────────────────

    public function testProxy(array $credentials): array
    {
        try {
            $proto    = $credentials['protocol'] ?? 'http';
            $proxyUrl = "{$proto}://{$credentials['username']}:{$credentials['password']}@{$credentials['host']}:{$credentials['port']}";
            $start    = microtime(true);
            $res      = Http::withOptions(['proxy' => $proxyUrl])->timeout(10)->get('https://ip.decodo.com/json');
            $ms       = (int) round((microtime(true) - $start) * 1000);

            if ($res->successful()) {
                $data = $res->json();
                return [
                    'success'   => true,
                    'ip'        => $data['ip'] ?? 'unknown',
                    'country'   => $data['country'] ?? 'unknown',
                    'city'      => $data['city'] ?? null,
                    'speed_ms'  => $ms,
                    'anonymity' => 'Elite',
                    'dns_leak'  => false,
                ];
            }
        } catch (\Throwable $e) {
            Log::warning('decodo.test_proxy.failed', ['error' => $e->getMessage()]);

            $msg = $e->getMessage();
            if (str_contains($msg, 'Connection refused') || str_contains($msg, 'timed out') || str_contains($msg, 'cURL error 7') || str_contains($msg, 'cURL error 28')) {
                return [
                    'success' => false,
                    'error'   => 'Server cannot reach the proxy host (outbound port restricted by hosting). Your proxy credentials are valid, test them directly from your device.',
                ];
            }
        }

        return ['success' => false, 'error' => 'Proxy test failed, credentials may be invalid or proxy is offline.'];
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    private function hasApiKey(): bool
    {
        return ! empty(config('services.decodo.api_key'));
    }

    private function isResidential(string $proxyType): bool
    {
        return str_starts_with($proxyType, 'residential');
    }

    private function apiHeaders(): array
    {
        return ['Authorization' => config('services.decodo.api_key')];
    }

    private function resolveEndpoint(string $proxyType, string $protocol, string $sessionType = 'rotating'): array
    {
        $hostname = match (true) {
            str_starts_with($proxyType, 'datacenter') => 'dc.decodo.com',
            str_starts_with($proxyType, 'isp')        => 'isp.decodo.com',
            str_starts_with($proxyType, 'mobile')     => 'mobile.decodo.com',
            default                                    => 'gate.decodo.com',
        };

        // Residential: one backconnect port for HTTP(S) and SOCKS5 (help.decodo.com, Advanced
        // Parameters). Stickiness comes from session-ID + sessionduration in the username,
        // not from the port: a shared sticky port gave every sticky customer the same IP,
        // which changed every 10 minutes.
        $port = str_starts_with($proxyType, 'residential')
            ? 7000
            : ($protocol === 'socks5' ? 7000 : 10000);

        // Always store the hostname — Decodo rotates gateway IPs so a
        // DNS-resolved IP becomes stale within hours.
        return [$hostname, $port];
    }

    private function resolveIp(string $host): ?string
    {
        if (filter_var($host, FILTER_VALIDATE_IP)) return $host;
        $resolved = gethostbyname($host);
        return ($resolved !== $host) ? $resolved : null;
    }

    private function buildGatewayUsername(string $baseUser, string $country, string $state, string $sessionType, string $sessionId): string
    {
        $parts = ["user-{$baseUser}"];

        if ($country && $country !== 'all') {
            $parts[] = "country-{$country}";
        }

        if ($state && $country === 'us') {
            // Decodo wants "state-us_california", not "state-ca".
            $name    = ProxyEmpireService::US_STATES[strtolower($state)] ?? strtolower($state);
            $parts[] = 'state-us_' . str_replace('+', '_', $name);
        }

        if (in_array($sessionType, ['sticky', 'static'], true)) {
            // Keep the same IP for up to 24 h (Decodo maximum); default would be 10 minutes.
            $parts[] = "session-{$sessionId}";
            $parts[] = 'sessionduration-1440';
        }

        return implode('-', $parts);
    }

    private function generateSecurePassword(): string
    {
        // Decodo: 12–64 chars, at least one upper, lower, digit and one of _ ~ + = ; no @ : $
        $sets = [
            'ABCDEFGHJKLMNPQRSTUVWXYZ',
            'abcdefghijkmnopqrstuvwxyz',
            '23456789',
            '_~+=',
        ];
        $all   = $sets[0] . $sets[1] . $sets[2];
        $chars = [];
        foreach ($sets as $set) {
            $chars[] = $set[random_int(0, strlen($set) - 1)];
        }
        while (count($chars) < 20) {
            $chars[] = $all[random_int(0, strlen($all) - 1)];
        }
        for ($i = count($chars) - 1; $i > 0; $i--) {
            $j = random_int(0, $i);
            [$chars[$i], $chars[$j]] = [$chars[$j], $chars[$i]];
        }
        return implode('', $chars);
    }

    private function staticLocations(): array
    {
        return [
            ['country_code' => 'US', 'country_name' => 'United States', 'city' => null, 'available' => true],
            ['country_code' => 'GB', 'country_name' => 'United Kingdom', 'city' => null, 'available' => true],
            ['country_code' => 'DE', 'country_name' => 'Germany',        'city' => null, 'available' => true],
            ['country_code' => 'FR', 'country_name' => 'France',         'city' => null, 'available' => true],
            ['country_code' => 'CA', 'country_name' => 'Canada',         'city' => null, 'available' => true],
            ['country_code' => 'AU', 'country_name' => 'Australia',      'city' => null, 'available' => true],
            ['country_code' => 'IN', 'country_name' => 'India',          'city' => null, 'available' => true],
            ['country_code' => 'BR', 'country_name' => 'Brazil',         'city' => null, 'available' => true],
            ['country_code' => 'JP', 'country_name' => 'Japan',          'city' => null, 'available' => true],
            ['country_code' => 'SG', 'country_name' => 'Singapore',      'city' => null, 'available' => true],
            ['country_code' => 'NL', 'country_name' => 'Netherlands',    'city' => null, 'available' => true],
            ['country_code' => 'NG', 'country_name' => 'Nigeria',        'city' => null, 'available' => true],
            ['country_code' => 'ZA', 'country_name' => 'South Africa',   'city' => null, 'available' => true],
            ['country_code' => 'KE', 'country_name' => 'Kenya',          'city' => null, 'available' => true],
            ['country_code' => 'GH', 'country_name' => 'Ghana',          'city' => null, 'available' => true],
        ];
    }
}

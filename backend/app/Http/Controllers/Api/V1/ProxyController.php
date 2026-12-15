<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\ProxyApiKey;
use App\Models\ProxyListing;
use App\Models\ProxySubscription;
use App\Models\ProxyTrial;
use App\Models\Service;
use App\Models\UserIpWhitelist;
use App\Services\Proxy\BrightDataService;
use App\Services\Proxy\DecodoService;
use App\Services\Proxy\ProxyProvisioningService;
use App\Services\Proxy\ProxyRoutingEngine;
use App\Support\ApiResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class ProxyController extends Controller
{
    public function __construct(
        private readonly ProxyProvisioningService $provisioning,
        private readonly ProxyRoutingEngine       $routing,
        private readonly DecodoService            $decodo,
        private readonly BrightDataService        $brightData,
    ) {}

    // ─── Catalog ──────────────────────────────────────────────────────────────

    public function plans()
    {
        $services = Service::where('category', 'proxy')->where('is_active', true)->get();

        $plans = $services->map(function ($svc) {
            $config = $svc->config ?? [];
            return [
                'code'          => $svc->code,
                'name'          => $svc->name,
                'description'   => $svc->description,
                'proxy_type'    => $config['proxy_type'] ?? '',
                'subtypes'      => $config['subtypes'] ?? [],
                'protocols'     => $config['protocols'] ?? ['http'],
                'bandwidths'    => $config['bandwidths'] ?? null,
                'ip_packages'   => $config['ip_packages'] ?? null,
                'price_per_gb'  => isset($config['price_per_gb'])
                    ? round($config['price_per_gb'] * (1 + ($svc->markup_percent / 100)) / 100, 2)
                    : null,
                'price_per_ip'  => isset($config['price_per_ip'])
                    ? round($config['price_per_ip'] * (1 + ($svc->markup_percent / 100)) / 100, 2)
                    : null,
                'price_dedicated'=> isset($config['price_dedicated'])
                    ? round($config['price_dedicated'] * (1 + ($svc->markup_percent / 100)) / 100, 2)
                    : null,
                'max_threads'   => $config['max_threads'] ?? 100,
                'trial_gb'      => $config['trial_gb'] ?? null,
            ];
        });

        return ApiResponse::ok($plans);
    }

    public function locations(Request $request)
    {
        $request->validate(['proxy_type' => ['nullable', 'string']]);
        $proxyType = $request->input('proxy_type', 'residential');

        // Try primary provider, fall back to secondary
        $locations = [];
        try {
            $provider  = $this->routing->selectProvider($proxyType);
            $locations = $provider === 'decodo'
                ? $this->decodo->getLocations($proxyType)
                : $this->brightData->getLocations($proxyType);
        } catch (\Throwable) {
            // Return a fallback static list if providers unreachable
            $locations = $this->staticLocationFallback();
        }

        return ApiResponse::ok($locations);
    }

    public function usStateAvailability()
    {
        $available = $this->decodo->getAvailableUsStates();
        return ApiResponse::ok(['states' => $available, 'from_api' => ! empty($available)]);
    }

    public function priceEstimate(Request $request)
    {
        $request->validate([
            'proxy_type'   => ['required', 'string'],
            'bandwidth_gb' => ['nullable', 'numeric', 'min:0.1'],
            'ip_count'     => ['nullable', 'integer', 'min:1'],
            'duration_days'=> ['nullable', 'integer', 'min:1'],
        ]);

        $service = Service::where('category', 'proxy')->where('is_active', true)->first();

        $amountMinor = $this->provisioning->calculatePrice(
            $service,
            $request->input('proxy_type'),
            $request->input('bandwidth_gb'),
            (int) $request->input('ip_count', 1),
            (int) $request->input('duration_days', 30),
        );

        return ApiResponse::ok([
            'amount'       => '$' . number_format($amountMinor / 100, 2),
            'amount_minor' => $amountMinor,
            'currency'     => 'USD',
        ]);
    }

    // ─── Marketplace ──────────────────────────────────────────────────────────

    public function marketplace(Request $request)
    {
        $request->validate([
            'country'    => ['nullable', 'string', 'max:5'],
            'state'      => ['nullable', 'string', 'max:5'],
            'type'       => ['nullable', 'in:wifi,cell'],
            'protocol'   => ['nullable', 'in:http,socks5'],
            'per_page'   => ['nullable', 'integer', 'min:10', 'max:100'],
        ]);

        $q = ProxyListing::where('is_available', true)
            ->orderBy('sort_order');

        if ($country = strtoupper($request->input('country', ''))) {
            $q->where('country_code', $country);
        }
        if ($state = strtoupper($request->input('state', ''))) {
            $q->where('state_code', $state);
        }
        if ($type = $request->input('type')) {
            $q->where('connection_type', $type);
        }
        if ($protocol = $request->input('protocol')) {
            $q->where('protocol', $protocol);
        }

        $perPage = (int) $request->input('per_page', 20);
        $paged   = $q->paginate($perPage);

        return ApiResponse::ok([
            'items' => $paged->map(fn($l) => $l->toMarketplaceArray())->values(),
            'meta'  => [
                'current_page' => $paged->currentPage(),
                'last_page'    => $paged->lastPage(),
                'per_page'     => $paged->perPage(),
                'total'        => $paged->total(),
            ],
        ]);
    }

    public function marketplaceCountries()
    {
        // US states
        $usStates = ProxyListing::where('country_code', 'US')
            ->where('is_available', true)
            ->whereNotNull('state_code')
            ->selectRaw('state_code, state_name, COUNT(*) as count')
            ->groupBy('state_code', 'state_name')
            ->orderBy('state_code')
            ->get()
            ->map(fn($r) => ['code' => $r->state_code, 'name' => $r->state_name, 'count' => (int) $r->count]);

        // World countries (non-US)
        $world = ProxyListing::where('country_code', '!=', 'US')
            ->where('is_available', true)
            ->selectRaw('country_code, country_name, COUNT(*) as count')
            ->groupBy('country_code', 'country_name')
            ->orderBy('country_name')
            ->get()
            ->map(fn($r) => ['code' => $r->country_code, 'name' => $r->country_name, 'count' => (int) $r->count]);

        $usTotal    = ProxyListing::where('country_code', 'US')->where('is_available', true)->count();
        $worldTotal = ProxyListing::where('country_code', '!=', 'US')->where('is_available', true)->count();

        return ApiResponse::ok([
            'us_total'    => $usTotal,
            'world_total' => $worldTotal,
            'us_states'   => $usStates,
            'world'       => $world,
        ]);
    }

    public function purchaseListing(Request $request, string $id)
    {
        $request->validate([
            'duration_days'  => ['nullable', 'integer', 'in:1,7,14,21,30'],
            'speed_upgrade'  => ['nullable', 'boolean'],
            'access_ip'      => ['nullable', 'ip'],
        ]);

        $listing = ProxyListing::where('public_id', $id)->where('is_available', true)->firstOrFail();
        $days    = (int) $request->input('duration_days', 30);
        $speed   = (bool) $request->input('speed_upgrade', false);
        $accessIp = $request->input('access_ip');

        try {
            $sub = $this->provisioning->purchaseListing($request->user(), $listing, $days, $speed, $accessIp);
        } catch (\RuntimeException $e) {
            return ApiResponse::fail($e->getMessage(), null, 422);
        }

        $this->syncUserIpsToSubscription($request->user(), $sub);

        return ApiResponse::ok($this->formatSubscription($sub, true), 'Proxy purchased successfully.');
    }

    public function socialBuy(Request $request)
    {
        $validated = $request->validate([
            'connection_type' => ['required', 'in:wifi,cell,all'],
            'protocol'        => ['required', 'in:http,socks5'],
            'duration_days'   => ['required', 'integer', 'in:1,7,14,21,30'],
            'quantity'        => ['required', 'integer', 'min:1', 'max:50'],
            'country_code'    => ['nullable', 'string', 'size:2'],
            'state_code'      => ['nullable', 'string', 'max:5'],
            'carrier'         => ['nullable', 'string', 'max:80'],
            'speed_upgrade'   => ['nullable', 'boolean'],
            'session_type'    => ['nullable', 'in:rotating,sticky'],
            'access_ip'       => ['nullable', 'ip'],
            'rotation_minutes'=> ['nullable', 'integer', 'in:5,10,30'],
        ]);

        try {
            $subscriptions = $this->provisioning->purchaseSocialPlan($request->user(), $validated);
        } catch (\Throwable $e) {
            return ApiResponse::fail($e->getMessage(), null, 422);
        }

        foreach ($subscriptions as $sub) {
            $this->syncUserIpsToSubscription($request->user(), $sub);
        }

        return ApiResponse::ok(
            array_map(fn($s) => $this->formatSubscription($s, true), $subscriptions),
            count($subscriptions) . ' proxy(ies) activated successfully.',
        );
    }

    // ─── IP Whitelist ──────────────────────────────────────────────────────────

    public function getWhitelist(Request $request)
    {
        $ips = UserIpWhitelist::where('user_id', $request->user()->id)
            ->orderBy('created_at')
            ->pluck('ip_address');

        return ApiResponse::ok(['ips' => $ips]);
    }

    public function updateWhitelist(Request $request)
    {
        $request->validate([
            'ips'   => ['required', 'array', 'max:5'],
            'ips.*' => ['required', 'ip'],
        ]);

        $user = $request->user();
        $ips  = array_unique(array_filter($request->input('ips')));

        UserIpWhitelist::where('user_id', $user->id)->delete();

        foreach ($ips as $ip) {
            UserIpWhitelist::create(['user_id' => $user->id, 'ip_address' => $ip]);
        }

        // Always update the master Decodo sub-user (all gateway proxies share this username).
        // Also update any numerically-IDed sub-users the user may have.
        $masterSubUserId = config('services.decodo.sub_user_id');
        if ($masterSubUserId) {
            $this->decodo->updateSubUserAllowedIps($masterSubUserId, $ips);
        }

        // Update ISP sub-user if the user has active ISP subscriptions.
        // The ISP sub-user ID is shared across all ISP buyers, so we aggregate
        // all active ISP users' IPs to avoid overwriting each other's whitelists.
        $ispSubUserId = config('services.decodo.isp_sub_user_id');
        if ($ispSubUserId) {
            $hasIspSub = ProxySubscription::where('user_id', $user->id)
                ->where('status', 'active')
                ->where('proxy_type', 'isp_static')
                ->exists();

            if ($hasIspSub) {
                // Collect IPs from ALL active ISP proxy owners so we don't erase other users
                $allIspUserIds = ProxySubscription::where('status', 'active')
                    ->where('proxy_type', 'isp_static')
                    ->pluck('user_id')
                    ->unique();

                $allIspIps = \App\Models\UserIpWhitelist::whereIn('user_id', $allIspUserIds)
                    ->pluck('ip_address')
                    ->unique()
                    ->values()
                    ->all();

                $this->decodo->updateSubUserAllowedIps($ispSubUserId, $allIspIps);

                // Mark all this user's ISP subs as IP-auth enabled
                ProxySubscription::where('user_id', $user->id)
                    ->where('status', 'active')
                    ->where('proxy_type', 'isp_static')
                    ->get()
                    ->each(function (ProxySubscription $sub) {
                        $config = $sub->config ?? [];
                        $config['ip_auth_enabled'] = true;
                        $sub->update(['config' => $config]);
                    });
            }
        }

        ProxySubscription::where('user_id', $user->id)
            ->where('status', 'active')
            ->get()
            ->each(function (ProxySubscription $sub) use ($ips, $masterSubUserId) {
                $id = $sub->provider_subscription_id;
                if (is_numeric($id) && $id !== $masterSubUserId) {
                    if ($this->decodo->updateSubUserAllowedIps($id, $ips)) {
                        $config = $sub->config ?? [];
                        $config['ip_auth_enabled'] = true;
                        $sub->update(['config' => $config]);
                    }
                }
            });

        return ApiResponse::ok(['ips' => $ips], 'IP whitelist updated.');
    }

    // ─── Auto-renew toggle ────────────────────────────────────────────────────

    public function toggleAutoRenew(Request $request, string $id)
    {
        $sub = ProxySubscription::where('public_id', $id)
            ->where('user_id', $request->user()->id)
            ->firstOrFail();

        $sub->update(['auto_renew' => ! $sub->auto_renew]);

        return ApiResponse::ok(['auto_renew' => $sub->auto_renew]);
    }

    // ─── 1-hour refund ────────────────────────────────────────────────────────

    public function refundSubscription(Request $request, string $id)
    {
        $sub = ProxySubscription::where('public_id', $id)
            ->where('user_id', $request->user()->id)
            ->where('status', 'active')
            ->firstOrFail();

        if (! $sub->provisioned_at || $sub->provisioned_at->diffInMinutes(now()) > 60) {
            return ApiResponse::fail('Refund window has passed. Refunds are only available within 1 hour of activation.', null, 422);
        }

        // Proxies on the shared gateway login (ProxyEmpire, and Decodo when no sub-user could be
        // made) cannot be revoked after a refund, so the login would keep working for free.
        // Those refunds go through support, who can check usage first.
        $sharedLogin = $sub->provider === 'proxyempire'
            || ($sub->provider === 'decodo' && ! is_numeric((string) $sub->provider_subscription_id));
        if ($sharedLogin) {
            return ApiResponse::fail('This proxy can\'t be refunded automatically. Please contact support and we will sort it out.', null, 422);
        }

        // Two refund clicks at once must not both pay out.
        $lock = \Illuminate\Support\Facades\Cache::lock('proxy_refund:' . $sub->public_id, 30);
        if (! $lock->get()) {
            return ApiResponse::fail('A refund for this proxy is already being processed.', null, 409);
        }

        try {
            $sub->refresh();
            if ($sub->status !== 'active') {
                return ApiResponse::fail('This proxy is not active.', null, 422);
            }
            $this->provisioning->refundSubscription($sub, $request->user());
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::error('proxy.refund.failed', [
                'subscription_id' => $sub->public_id,
                'user_id'         => $request->user()->id,
                'error'           => $e->getMessage(),
                'trace'           => $e->getTraceAsString(),
            ]);
            return ApiResponse::fail('Refund failed: ' . $e->getMessage(), null, 422);
        } finally {
            $lock->release();
        }

        return ApiResponse::ok(null, 'Refund processed. Funds returned to your wallet.');
    }

    // ─── My proxies history ────────────────────────────────────────────────────

    public function history(Request $request)
    {
        $subs = ProxySubscription::where('user_id', $request->user()->id)
            ->whereIn('status', ['expired', 'cancelled', 'suspended'])
            ->orderByDesc('created_at')
            ->limit(50)
            ->get()
            ->map(fn($s) => $this->formatSubscription($s));

        return ApiResponse::ok(['items' => $subs]);
    }

    // ─── My proxies ───────────────────────────────────────────────────────────

    public function index(Request $request)
    {
        $subs = ProxySubscription::where('user_id', $request->user()->id)
            ->whereNotIn('status', ['cancelled'])
            ->orderByDesc('created_at')
            ->get()
            ->map(fn($s) => $this->formatSubscription($s));

        return ApiResponse::ok(['items' => $subs]);
    }

    public function show(Request $request, string $id)
    {
        $sub = ProxySubscription::where('public_id', $id)
            ->where('user_id', $request->user()->id)
            ->firstOrFail();

        return ApiResponse::ok($this->formatSubscription($sub, true));
    }

    // ─── Actions ──────────────────────────────────────────────────────────────

    public function rotate(Request $request, string $id)
    {
        $sub = ProxySubscription::where('public_id', $id)
            ->where('user_id', $request->user()->id)
            ->where('status', 'active')
            ->firstOrFail();

        $sub = $this->provisioning->rotateCredentials($sub);

        return ApiResponse::ok($this->formatSubscription($sub, true), 'Session rotated.');
    }

    public function renew(Request $request, string $id)
    {
        $request->validate(['duration_days' => ['nullable', 'integer', 'min:1', 'max:365']]);

        $sub  = ProxySubscription::where('public_id', $id)
            ->where('user_id', $request->user()->id)
            ->whereIn('status', ['active', 'expired'])
            ->firstOrFail();

        $days = (int) $request->input('duration_days', 30);
        $sub  = $this->provisioning->renew($sub, $request->user(), $days);

        return ApiResponse::ok($this->formatSubscription($sub, true), 'Subscription renewed.');
    }

    public function cancel(Request $request, string $id)
    {
        $sub = ProxySubscription::where('public_id', $id)
            ->where('user_id', $request->user()->id)
            ->where('status', 'active')
            ->firstOrFail();

        $this->provisioning->cancel($sub);

        return ApiResponse::ok(null, 'Subscription cancelled.');
    }

    public function usage(Request $request, string $id)
    {
        $sub = ProxySubscription::where('public_id', $id)
            ->where('user_id', $request->user()->id)
            ->firstOrFail();

        $this->provisioning->syncUsage($sub);
        $sub->refresh();

        $logs = $sub->usageLogs()
            ->orderByDesc('created_at')
            ->limit(50)
            ->get()
            ->map(fn($l) => [
                'event'        => $l->event_type,
                'bandwidth_mb' => $l->bandwidth_mb,
                'data'         => $l->data,
                'at'           => $l->created_at?->toISOString(),
            ]);

        return ApiResponse::ok([
            'bandwidth_gb_used'    => $sub->bandwidth_gb_used,
            'bandwidth_gb_total'   => $sub->bandwidth_gb_total,
            'bandwidth_percent'    => $sub->bandwidthPercent(),
            'bandwidth_remaining'  => $sub->bandwidthRemaining(),
            'last_synced_at'       => $sub->last_synced_at?->toISOString(),
            'logs'                 => $logs,
        ]);
    }

    public function testProxy(Request $request, string $id)
    {
        $sub = ProxySubscription::where('public_id', $id)
            ->where('user_id', $request->user()->id)
            ->where('status', 'active')
            ->firstOrFail();

        $creds  = $sub->toCredentials();
        $result = $sub->provider === 'decodo'
            ? $this->decodo->testProxy($creds)
            : $this->brightData->testProxy($creds);

        return ApiResponse::ok($result);
    }

    // ─── Trial ────────────────────────────────────────────────────────────────

    public function claimTrial(Request $request)
    {
        $user = $request->user();

        $sub = $this->provisioning->claimTrial($user);

        return ApiResponse::ok($this->formatSubscription($sub, true), 'Free trial proxy activated.');
    }

    public function trialStatus(Request $request)
    {
        $trial   = ProxyTrial::where('user_id', $request->user()->id)->first();
        $claimed = $trial !== null;

        return ApiResponse::ok([
            'claimed'    => $claimed,
            'expires_at' => $trial?->expires_at?->toISOString(),
        ]);
    }

    // ─── Connection examples ───────────────────────────────────────────────────

    public function connectionExamples(Request $request, string $id)
    {
        $sub  = ProxySubscription::where('public_id', $id)
            ->where('user_id', $request->user()->id)
            ->firstOrFail();
        $c    = $sub->toCredentials();
        $pass = $c['password'] ?? '';

        $examples = [
            'curl' => "curl --proxy {$c['protocol']}://{$c['username']}:{$pass}@{$c['host']}:{$c['port']} https://ip.decodo.com",
            'python' => implode("\n", [
                "import requests",
                "",
                "proxies = {",
                "    'http':  '{$c['protocol']}://{$c['username']}:{$pass}@{$c['host']}:{$c['port']}',",
                "    'https': '{$c['protocol']}://{$c['username']}:{$pass}@{$c['host']}:{$c['port']}',",
                "}",
                "",
                "response = requests.get('https://ip.decodo.com', proxies=proxies)",
                "print(response.json())",
            ]),
            'nodejs' => implode("\n", [
                "const { HttpsProxyAgent } = require('https-proxy-agent');",
                "const fetch = require('node-fetch');",
                "",
                "const proxyUrl = '{$c['protocol']}://{$c['username']}:{$pass}@{$c['host']}:{$c['port']}';",
                "const agent = new HttpsProxyAgent(proxyUrl);",
                "",
                "fetch('https://ip.decodo.com', { agent })",
                "  .then(r => r.json())",
                "  .then(console.log);",
            ]),
            'php' => implode("\n", [
                "\$ch = curl_init('https://ip.decodo.com');",
                "curl_setopt(\$ch, CURLOPT_PROXY, '{$c['host']}:{$c['port']}');",
                "curl_setopt(\$ch, CURLOPT_PROXYUSERPWD, '{$c['username']}:{$pass}');",
                "curl_setopt(\$ch, CURLOPT_PROXYTYPE, CURLPROXY_HTTP);",
                "curl_setopt(\$ch, CURLOPT_RETURNTRANSFER, true);",
                "\$result = curl_exec(\$ch);",
                "echo \$result;",
            ]),
        ];

        if ($c['protocol'] === 'socks5') {
            $examples['curl'] = "curl --socks5 {$c['host']}:{$c['port']} -U {$c['username']}:{$pass} https://ip.decodo.com";
        }

        return ApiResponse::ok($examples);
    }

    // ─── API Keys (reseller) ──────────────────────────────────────────────────

    public function listApiKeys(Request $request)
    {
        $keys = ProxyApiKey::where('user_id', $request->user()->id)
            ->orderByDesc('created_at')
            ->get()
            ->map(fn($k) => [
                'id'           => $k->public_id,
                'name'         => $k->name,
                'prefix'       => $k->key_prefix,
                'scopes'       => $k->scopes,
                'ip_whitelist' => $k->ip_whitelist,
                'is_active'    => $k->is_active,
                'request_count'=> $k->request_count,
                'last_used_at' => $k->last_used_at?->toISOString(),
                'created_at'   => $k->created_at->toISOString(),
            ]);

        return ApiResponse::ok($keys);
    }

    public function createApiKey(Request $request)
    {
        $request->validate([
            'name'         => ['required', 'string', 'max:80'],
            'scopes'       => ['nullable', 'array'],
            'scopes.*'     => ['string', 'in:buy,renew,check,credentials'],
            'ip_whitelist' => ['nullable', 'array'],
            'ip_whitelist.*' => ['ip'],
        ]);

        if (ProxyApiKey::where('user_id', $request->user()->id)->where('is_active', true)->count() >= 10) {
            return ApiResponse::fail('Maximum of 10 active API keys allowed.', null, 422);
        }

        $rawKey = ProxyApiKey::generateRawKey();

        $key = ProxyApiKey::create([
            'public_id'    => (string) Str::uuid(),
            'user_id'      => $request->user()->id,
            'name'         => $request->input('name'),
            'key_hash'     => ProxyApiKey::hashKey($rawKey),
            'key_prefix'   => substr($rawKey, 0, 10),
            'scopes'       => $request->input('scopes'),
            'ip_whitelist' => $request->input('ip_whitelist'),
        ]);

        return ApiResponse::ok([
            'id'     => $key->public_id,
            'name'   => $key->name,
            'key'    => $rawKey,  // Only returned once
            'prefix' => $key->key_prefix,
        ], 'API key created. Save the key, it won\'t be shown again.');
    }

    public function rotateApiKey(Request $request, string $id)
    {
        $key    = ProxyApiKey::where('public_id', $id)->where('user_id', $request->user()->id)->firstOrFail();
        $rawKey = ProxyApiKey::generateRawKey();

        $key->update([
            'key_hash'   => ProxyApiKey::hashKey($rawKey),
            'key_prefix' => substr($rawKey, 0, 10),
        ]);

        return ApiResponse::ok(['key' => $rawKey, 'prefix' => $key->key_prefix], 'API key rotated.');
    }

    public function revokeApiKey(Request $request, string $id)
    {
        $key = ProxyApiKey::where('public_id', $id)->where('user_id', $request->user()->id)->firstOrFail();
        $key->update(['is_active' => false]);

        return ApiResponse::ok(null, 'API key revoked.');
    }

    // ─── Format helper ────────────────────────────────────────────────────────

    private function syncUserIpsToSubscription(\App\Models\User $user, ProxySubscription $sub): void
    {
        $ips = UserIpWhitelist::where('user_id', $user->id)->pluck('ip_address')->toArray();
        if (empty($ips)) return;

        $id = $sub->provider_subscription_id;
        if (is_numeric($id) && $this->decodo->updateSubUserAllowedIps($id, $ips)) {
            $config = $sub->config ?? [];
            $config['ip_auth_enabled'] = true;
            $sub->update(['config' => $config]);
        }
    }

    private function formatSubscription(ProxySubscription $sub, bool $withCredentials = false): array
    {
        // resolved_ip stored at provisioning time; fall back to live DNS for old subscriptions
        $resolvedIp = $sub->config['resolved_ip'] ?? null;
        if (! $resolvedIp && ! filter_var($sub->host, FILTER_VALIDATE_IP)) {
            $cacheKey   = 'proxy.host_ip.' . md5($sub->host);
            $resolvedIp = \Illuminate\Support\Facades\Cache::remember($cacheKey, 3600, function () use ($sub) {
                $ip = gethostbyname($sub->host);
                return ($ip !== $sub->host) ? $ip : null;
            });
        }

        $data = [
            'id'                   => $sub->public_id,
            'provider'             => $sub->provider,
            'proxy_type'           => $sub->proxy_type,
            'proxy_type_label'     => ProxySubscription::typeLabel($sub->proxy_type),
            'protocol'             => $sub->protocol,
            'host'                 => $sub->host,
            'ip'                   => $resolvedIp,
            'port'                 => $sub->port,
            'username'             => $sub->username,
            'location_country'     => $sub->location_country,
            'location_city'        => $sub->location_city,
            'isp'                  => $sub->config['isp'] ?? null,
            'state_code'           => $sub->config['state_code'] ?? null,
            'ip_auth_enabled'      => (bool) ($sub->config['ip_auth_enabled'] ?? false),
            'bandwidth_gb_total'   => (float) $sub->bandwidth_gb_total,
            'bandwidth_gb_used'    => (float) $sub->bandwidth_gb_used,
            'bandwidth_percent'    => $sub->bandwidthPercent(),
            'bandwidth_remaining'  => $sub->bandwidthRemaining(),
            'ip_count'             => $sub->ip_count,
            'threads'              => $sub->threads,
            'status'               => $sub->status,
            'is_trial'             => $sub->is_trial,
            'auto_renew'           => $sub->auto_renew,
            'expires_at'           => $sub->expires_at?->toISOString(),
            'provisioned_at'       => $sub->provisioned_at?->toISOString(),
            'last_synced_at'       => $sub->last_synced_at?->toISOString(),
        ];

        if ($withCredentials) {
            $creds = $sub->toCredentials();
            $data['password']     = $creds['password'];
            $data['proxy_url']    = $creds['proxy_url'];
            $data['ip']           = $creds['ip'] ?? $resolvedIp;
            $data['proxy_url_ip'] = $creds['proxy_url_ip'] ?? null;
        }

        return $data;
    }

    private function staticLocationFallback(): array
    {
        return [
            ['country_code' => 'US', 'country_name' => 'United States', 'city' => null, 'available' => true],
            ['country_code' => 'GB', 'country_name' => 'United Kingdom', 'city' => null, 'available' => true],
            ['country_code' => 'DE', 'country_name' => 'Germany', 'city' => null, 'available' => true],
            ['country_code' => 'FR', 'country_name' => 'France', 'city' => null, 'available' => true],
            ['country_code' => 'CA', 'country_name' => 'Canada', 'city' => null, 'available' => true],
            ['country_code' => 'AU', 'country_name' => 'Australia', 'city' => null, 'available' => true],
            ['country_code' => 'NG', 'country_name' => 'Nigeria', 'city' => null, 'available' => true],
            ['country_code' => 'IN', 'country_name' => 'India', 'city' => null, 'available' => true],
            ['country_code' => 'BR', 'country_name' => 'Brazil', 'city' => null, 'available' => true],
            ['country_code' => 'SG', 'country_name' => 'Singapore', 'city' => null, 'available' => true],
            ['country_code' => 'JP', 'country_name' => 'Japan', 'city' => null, 'available' => true],
            ['country_code' => 'NL', 'country_name' => 'Netherlands', 'city' => null, 'available' => true],
        ];
    }
}

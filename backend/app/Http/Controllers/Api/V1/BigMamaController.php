<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\ProxySubscription;
use App\Models\ProxyUsageLog;
use App\Services\Ledger\ChartOfAccounts;
use App\Services\Proxy\BigMamaService;
use App\Services\Wallet\WalletService;
use App\Support\ApiResponse;
use App\Support\Audit;
use App\Support\Money;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use RuntimeException;

class BigMamaController extends Controller
{
    public function __construct(
        private readonly BigMamaService $bigMama,
        private readonly WalletService  $wallets,
    ) {}

    // ─── Browse live marketplace ──────────────────────────────────────────────

    public function agents(Request $request)
    {
        $request->validate([
            'cursor'  => ['nullable', 'string'],
            'cc'      => ['nullable', 'string', 'size:2'],
            'city'    => ['nullable', 'string', 'max:100'],
            'conn'    => ['nullable', 'in:wifi,cell'],
            'reg'     => ['nullable', 'string', 'max:100'],
            'isp'     => ['nullable', 'string', 'max:100'],
            'exstars' => ['nullable', 'integer', 'between:1,5'],
            'leases'  => ['nullable', 'in:none,some'],
            'fresh'   => ['nullable', 'in:fresh,worn'],
            'zip'     => ['nullable', 'string', 'max:20'],
        ]);

        try {
            $data = $this->bigMama->getAgents($request->only([
                'cursor', 'cc', 'city', 'conn', 'reg', 'isp', 'exstars', 'leases', 'fresh', 'zip',
            ]));

            return ApiResponse::ok([
                'agents'   => $data['agents']   ?? [],
                'cursor'   => $data['cursor']   ?? null,
                'total'    => $data['total']     ?? 0,
                'segments' => $data['segments']  ?? null,
            ]);
        } catch (\Throwable $e) {
            Log::warning('bigmama.agents.error', ['error' => $e->getMessage()]);
            return ApiResponse::fail('Could not load BigMama agents: ' . $e->getMessage(), null, 503);
        }
    }

    // ─── Lease an agent (deduct wallet) ──────────────────────────────────────

    public function lease(Request $request)
    {
        $request->validate([
            'agent_id'      => ['required', 'string'],
            'price_cents'   => ['required', 'integer', 'min:1'],
            'exclusive'     => ['boolean'],
            'duration_days' => ['integer', 'min:1', 'max:90'],
        ]);

        $user         = $request->user();
        $agentId      = (string) $request->input('agent_id');
        $priceCents   = (int)    $request->input('price_cents');
        $exclusive    = (bool)   $request->input('exclusive', false);
        $durationDays = (int)    $request->input('duration_days', 1);
        $markupPct    = 25; // default 25% markup

        // Amount charged to user = provider cost × (1 + markup) × days
        $providerCostMinor = $priceCents * $durationDays;          // cents = minor USD
        $chargeMinor       = (int) round($providerCostMinor * (1 + $markupPct / 100));
        $wallet            = $this->wallets->getOrCreate($user, 'USD');
        $idempKey          = 'bigmama_lease:' . $user->id . ':' . $agentId . ':' . now()->timestamp;

        $holdTx = $this->wallets->holdForPurchase(
            wallet:         $wallet,
            amount:         Money::minor($chargeMinor, 'USD'),
            idempotencyKey: $idempKey,
            reference:      $wallet,
            description:    "BigMama proxy lease ({$durationDays}d)",
        );

        try {
            $lease = $this->bigMama->leaseAgent($agentId, $priceCents, $exclusive);
            $socks = $lease['socks'] ?? [];
            $info  = $lease['info']  ?? [];
            $loc   = $info['loc']    ?? [];

            if ($durationDays > 1) {
                try {
                    $this->bigMama->setAutoRenew($lease['id'], true);
                } catch (\Throwable $e) {
                    Log::warning('bigmama.lease.autorenew_failed', ['lease' => $lease['id'], 'error' => $e->getMessage()]);
                }
            }
        } catch (\Throwable $e) {
            $this->wallets->refundSuspense($holdTx, 'bigmama_refund:' . $idempKey, $e->getMessage());
            return ApiResponse::fail($e instanceof \RuntimeException ? $e->getMessage() : 'The proxy could not be leased. Your wallet was not charged.', null, 422);
        }

        $sub = DB::transaction(function () use (
            $user, $lease, $socks, $info, $loc,
            $holdTx, $durationDays, $chargeMinor, $agentId, $priceCents, $exclusive
        ) {
            $s = new ProxySubscription([
                'public_id'                => (string) Str::uuid(),
                'user_id'                  => $user->id,
                'provider'                 => 'bigmama',
                'provider_subscription_id' => $lease['id'],
                'proxy_type'               => ($info['conn'] ?? 'wifi') === 'cell' ? 'mobile_rotating' : 'residential_rotating',
                'protocol'                 => 'socks5',
                'host'                     => $socks['host'] ?? 'market.bigmama.network',
                'port'                     => (int) ($socks['port'] ?? 1080),
                'username'                 => $socks['user'] ?? '',
                'location_country'         => strtoupper($loc['cc'] ?? ''),
                'location_city'            => $loc['city'] ?? null,
                'isp'                      => $loc['isp']           ?? null,
                'bandwidth_gb_total'       => 0,
                'bandwidth_gb_used'        => 0,
                'ip_count'                 => 1,
                'threads'                  => 10,
                'status'                   => 'active',
                'is_trial'                 => false,
                'duration_days'            => $durationDays,
                'expires_at'               => now()->addDays($durationDays),
                'provisioned_at'           => now(),
                'config'                   => [
                    'agent_id'          => $agentId,
                    'lease_id'          => $lease['id'],
                    'agent_ip'          => $info['ip']           ?? null,
                    'region'            => $loc['reg']           ?? null,
                    'isp'               => $loc['isp']           ?? null,
                    'conn'              => $info['conn']         ?? null,
                    'exclusive'         => $exclusive,
                    'daily_price_cents' => $priceCents,
                    'amount_minor'      => $chargeMinor,
                    'resolved_ip'       => $info['ip']           ?? null,
                    'socks_gateway_ip'  => $socks['ip']          ?? null,
                    'auto_renew'        => $durationDays > 1,
                ],
            ]);
            $s->setPassword($socks['pwd'] ?? '');
            $s->save();

            ProxyUsageLog::create([
                'subscription_id' => $s->id,
                'user_id'         => $user->id,
                'event_type'      => 'provisioned',
                'bandwidth_mb'    => 0,
                'data'            => ['provider' => 'bigmama', 'lease_id' => $lease['id']],
            ]);

            $this->wallets->settleSuspense($holdTx, 'bigmama_settle:' . $s->public_id);

            Audit::log('bigmama.leased', $user, [
                'subscription_id'  => $s->public_id,
                'lease_id'         => $lease['id'],
                'country'          => $loc['cc'] ?? '',
                'amount_minor'     => $chargeMinor,
            ]);

            return $s->fresh();
        });

        return ApiResponse::ok($this->formatSub($sub), 'Proxy leased successfully.', 201);
    }

    // ─── My BigMama leases ────────────────────────────────────────────────────

    public function myLeases(Request $request)
    {
        $subs = ProxySubscription::where('user_id', $request->user()->id)
            ->where('provider', 'bigmama')
            ->orderByDesc('created_at')
            ->get();

        return ApiResponse::ok($subs->map(fn ($s) => $this->formatSub($s)));
    }

    // ─── Refund / cancel a lease ─────────────────────────────────────────────

    public function refund(Request $request, string $id)
    {
        $sub = ProxySubscription::where('public_id', $id)
            ->where('user_id', $request->user()->id)
            ->where('provider', 'bigmama')
            ->firstOrFail();

        if ($sub->status !== 'active') {
            return ApiResponse::fail('This lease is not active.', null, 422);
        }

        $leaseId = $sub->config['lease_id'] ?? $sub->provider_subscription_id;

        try {
            $this->bigMama->refundLease($leaseId);
        } catch (\Throwable $e) {
            // Only refund the wallet when BigMama has actually refunded the lease to us.
            Log::warning('bigmama.refund.provider_failed', ['lease' => $leaseId, 'error' => $e->getMessage()]);
            return ApiResponse::fail('The provider did not accept a refund for this lease, so no refund was made. Contact support if the proxy is not working.', null, 409);
        }

        // BigMama refunds only the current one-day lease, so a multi-day purchase gets back the
        // current day plus the days not reached yet, never the days already used.
        $paidMinor   = (int) ($sub->config['amount_minor'] ?? 0);
        $paidDays    = max(1, (int) ($sub->duration_days ?: 1));
        $daysLeft    = $sub->expires_at ? (int) ceil(max(0, now()->diffInMinutes($sub->expires_at, false)) / 1440) : 1;
        $daysLeft    = min($paidDays, max(1, $daysLeft));
        $amountMinor = intdiv($paidMinor * $daysLeft, $paidDays);

        $done = DB::transaction(function () use ($sub, $request, $amountMinor) {
            // Lock the row so two refund clicks at once cannot both pass.
            $locked = ProxySubscription::whereKey($sub->id)->lockForUpdate()->first();
            if (! $locked || $locked->status !== 'active') {
                return false;
            }
            $locked->update(['status' => 'cancelled']);

            if ($amountMinor > 0) {
                $wallet = $this->wallets->getOrCreate($request->user(), 'USD');
                $this->wallets->fundFromPayment(
                    wallet:          $wallet,
                    amount:          Money::minor($amountMinor, 'USD'),
                    cashAccountCode: ChartOfAccounts::REFUND_EXPENSE,
                    idempotencyKey:  'bigmama_refund:' . $sub->public_id,
                    reference:       $sub,
                    description:     'BigMama lease refund',
                );
            }

            ProxyUsageLog::create([
                'subscription_id' => $sub->id,
                'user_id'         => $sub->user_id,
                'event_type'      => 'refund',
                'bandwidth_mb'    => 0,
                'data'            => ['amount_minor' => $amountMinor],
            ]);

            Audit::log('bigmama.refunded', $request->user(), [
                'subscription_id' => $sub->public_id,
                'amount_minor'    => $amountMinor,
            ]);
            return true;
        });

        if (! $done) {
            return ApiResponse::fail('This lease is not active.', null, 422);
        }

        return ApiResponse::ok(null, 'Lease cancelled and wallet refunded.');
    }

    // ─── Toggle autorenew ────────────────────────────────────────────────────

    public function toggleAutoRenew(Request $request, string $id)
    {
        $request->validate(['enabled' => ['required', 'boolean']]);

        $sub = ProxySubscription::where('public_id', $id)
            ->where('user_id', $request->user()->id)
            ->where('provider', 'bigmama')
            ->firstOrFail();

        $enabled = (bool) $request->input('enabled');
        $leaseId = $sub->config['lease_id'] ?? $sub->provider_subscription_id;

        try {
            $this->bigMama->setAutoRenew($leaseId, $enabled);
        } catch (\Throwable $e) {
            return ApiResponse::fail('Failed to toggle auto-renew: ' . $e->getMessage(), null, 422);
        }

        $config               = $sub->config ?? [];
        $config['auto_renew'] = $enabled;
        $sub->update(['config' => $config, 'auto_renew' => $enabled]);

        return ApiResponse::ok(['auto_renew' => $enabled], $enabled ? 'Auto-renew enabled.' : 'Auto-renew disabled.');
    }

    // ─── Format helper ────────────────────────────────────────────────────────

    private function formatSub(ProxySubscription $s): array
    {
        $config   = $s->config ?? [];
        $password = $s->getPassword();

        return [
            'id'               => $s->public_id,
            'provider'         => 'bigmama',
            'lease_id'         => $config['lease_id'] ?? $s->provider_subscription_id,
            'agent_id'         => $config['agent_id'] ?? null,
            'status'           => $s->status,
            'proxy_type'       => $s->proxy_type,
            'protocol'         => $s->protocol,
            'host'             => $s->host,
            'port'             => $s->port,
            'username'         => $s->username,
            'password'         => $password,
            'proxy_url'        => "socks5://{$s->username}:{$password}@{$s->host}:{$s->port}",
            'location_country' => $s->location_country,
            'location_city'    => $s->location_city,
            'isp'              => $s->isp ?? $config['isp'] ?? null,
            'region'           => $config['region'] ?? null,
            'conn'             => $config['conn'] ?? null,
            'agent_ip'         => $config['agent_ip'] ?? null,
            'exclusive'        => $config['exclusive'] ?? false,
            'auto_renew'       => $config['auto_renew'] ?? false,
            'daily_price_cents'=> $config['daily_price_cents'] ?? null,
            'duration_days'    => $s->duration_days,
            'expires_at'       => $s->expires_at?->toISOString(),
            'provisioned_at'   => $s->provisioned_at?->toISOString(),
            'created_at'       => $s->created_at->toISOString(),
        ];
    }
}

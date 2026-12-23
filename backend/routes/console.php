<?php

use Illuminate\Support\Facades\Schedule;

// Auto-cancel SMS number orders that expired without receiving a code
Schedule::command('orders:auto-cancel-expired')->everyMinute()->onOneServer();

// Periodic cleanup of expired idempotency keys
Schedule::call(function () {
    \DB::table('idempotency_keys')
        ->where('expires_at', '<', now())
        ->delete();
})->dailyAt('02:00')->name('cleanup-idempotency-keys')->onOneServer();

// Trim audit logs older than 1 year (financial logs are kept forever — this only touches operational ones)
Schedule::call(function () {
    \DB::table('audit_logs')
        ->whereNotIn('action', ['wallet.funded', 'wallet.held_for_purchase', 'wallet.purchase_settled', 'wallet.refunded', 'payment.succeeded', 'payment.failed'])
        ->where('created_at', '<', now()->subYear())
        ->delete();
})->weeklyOn(0, '03:00')->name('trim-audit-logs')->onOneServer();

// Proxies whose paid period has ended stop showing as "active" (nothing renews them automatically).
// Decodo customer logins (numeric sub-user id) are switched off at expiry so they stop working,
// and deleted 14 days later to free the sub-user slot (a renewal inside those 14 days switches it back on).
Schedule::call(function () {
    $decodo = app(\App\Services\Proxy\DecodoService::class);

    $due = \App\Models\ProxySubscription::where('status', 'active')
        ->whereNotNull('expires_at')
        ->where('expires_at', '<', now()->subMinutes(5))
        ->limit(500)
        ->get();

    foreach ($due as $sub) {
        $sub->update(['status' => 'expired']);
        if ($sub->provider === 'decodo' && is_numeric((string) $sub->provider_subscription_id)) {
            $decodo->disableSubUser((string) $sub->provider_subscription_id);
        }
    }
    if ($due->count() > 0) {
        \Illuminate\Support\Facades\Log::info('proxy.subscriptions_expired', ['count' => $due->count()]);
    }

    \App\Models\ProxySubscription::where('provider', 'decodo')
        ->where('status', 'expired')
        ->where('expires_at', '<', now()->subDays(14))
        ->whereNull('config->decodo_sub_user_deleted')
        ->limit(100)
        ->get()
        ->each(function ($sub) use ($decodo) {
            if (! is_numeric((string) $sub->provider_subscription_id)) {
                return;
            }
            $decodo->cancelSubscription((string) $sub->provider_subscription_id);
            $config = $sub->config ?? [];
            $config['decodo_sub_user_deleted'] = now()->toISOString();
            $sub->update(['config' => $config]);
        });
})->everyTenMinutes()->name('expire-proxy-subscriptions')->onOneServer();

// PVADeals LTR numbers that came back PENDING wait for the number_purchased webhook.
// If that webhook is missed (or the webhook URL is paused at PVADeals), ask the API directly.
Schedule::call(function () {
    $pva = app(\App\Services\Sms\PvaDealsService::class);
    \App\Models\ServiceOrder::where('status', 'provisioning')
        ->whereNotNull('provider_order_id')
        ->where('created_at', '<', now()->subMinute())
        ->where('created_at', '>', now()->subDays(7))
        ->whereNull('refunded_at')
        ->whereHas('service', fn ($q) => $q->where('provider', 'pvadeals'))
        ->with('transaction')
        ->limit(20)
        ->get()
        ->each(function ($order) use ($pva) {
            $data = $pva->getRequest((string) $order->provider_order_id);
            if (! $data) return;
            $status = strtoupper((string) ($data['status'] ?? ''));
            $number = (string) ($data['number'] ?? '');

            if ($number !== '' && $status !== 'PENDING') {
                $order->update([
                    'status'         => 'completed',
                    'delivery'       => array_merge((array) $order->delivery, [
                        'phone_number' => '+' . ltrim($number, '+'),
                        'expires_at'   => $data['endTime'] ?? ($order->delivery['expires_at'] ?? null),
                    ]),
                    'provisioned_at' => now(),
                ]);
                \Illuminate\Support\Facades\Log::info('pvadeals.ltr.provisioned_by_poll', ['order' => $order->public_id]);
                \App\Support\UserNotify::send($order->user, 'order_completed', 'LTR number ready',
                    'Your long-term rental number is ready.', ['order_id' => $order->public_id]);
            } elseif (in_array($status, ['FLAGGED', 'TIMEOUT'], true)) {
                // PVADeals cancelled it and refunded us, so refund the customer too.
                // The hold was already settled when the order went PENDING, so credit it back.
                $tx = $order->transaction;
                if (! $tx || $order->refunded_at) return;
                \Illuminate\Support\Facades\DB::transaction(function () use ($order, $tx, $status) {
                    $reason = 'The provider could not supply this number';
                    $fresh  = $tx->fresh();
                    $st     = $fresh->status instanceof \BackedEnum ? $fresh->status->value : (string) $fresh->status;
                    $wallets = app(\App\Services\Wallet\WalletService::class);
                    if ($st === 'processing') {
                        $wallets->refundSuspense($fresh, 'ltr_cancel:' . $order->public_id, $reason);
                    } else {
                        $wallets->fundFromPayment(
                            wallet:          $fresh->wallet,
                            amount:          \App\Support\Money::minor($fresh->amount_minor, $fresh->currency),
                            cashAccountCode: \App\Services\Ledger\ChartOfAccounts::SUSPENSE,
                            idempotencyKey:  'ltr_cancel:' . $order->public_id,
                            description:     'Refund: ' . $reason,
                        );
                    }
                    $order->update(['status' => 'refunded', 'failure_reason' => $reason, 'refunded_at' => now()]);
                });
                \Illuminate\Support\Facades\Log::warning('pvadeals.ltr.refunded_provider_cancelled', [
                    'order' => $order->public_id, 'provider_status' => $status,
                ]);
                \App\Support\UserNotify::send($order->user, 'order_refunded', 'Number refunded',
                    'We could not get your long-term number, so your wallet was refunded.', ['order_id' => $order->public_id]);
            }
        });
})->everyMinute()->name('pvadeals-ltr-provisioning-poll')->onOneServer()->withoutOverlapping();

// bills:reconcile: bill payments whose outcome was unclear (Flutterwave timed out).
// Flutterwave has a record → deliver and settle. Explicitly failed, or still no record
// after 30 minutes → refund the held funds.
Schedule::call(function () {
    $bills    = app(\App\Services\FlutterwaveBillsService::class);
    $purchase = app(\App\Services\ServicePurchaseService::class);
    \App\Models\ServiceOrder::where('status', 'provisioning')
        ->where('provider_order_id', 'like', 'bill-%')
        ->where('created_at', '<', now()->subMinute())
        ->whereHas('service', fn ($q) => $q->where('provider', 'flutterwave'))
        ->with(['service', 'transaction'])
        ->limit(20)
        ->get()
        ->each(function ($order) use ($bills, $purchase) {
            $holdTx = $order->transaction;
            if (! $holdTx) return;
            $ref    = (string) $order->provider_order_id;
            $record = $bills->status($ref);
            try {
                if ($record !== null && ! $bills->isFailedRecord($record)) {
                    $purchase->completeBillOrder($order, $holdTx, $record, $ref);
                    \Illuminate\Support\Facades\Log::channel('payments')->info('bills.reconciled_paid', ['order' => $order->public_id]);
                } elseif ($record !== null || $order->created_at->lt(now()->subMinutes(30))) {
                    $purchase->refundOrder($order, $holdTx, $record !== null
                        ? 'The biller declined this payment.'
                        : 'The biller never confirmed this payment, so it was not made.');
                }
            } catch (\Throwable $e) {
                \Illuminate\Support\Facades\Log::channel('payments')->error('bills.reconcile_failed', ['order' => $order->public_id, 'error' => $e->getMessage()]);
            }
        });
})->everyTwoMinutes()->name('bills-reconcile')->onOneServer()->withoutOverlapping();

// BigMama leases last one day. For multi-day purchases we let BigMama renew the same lease
// (same login for the customer) only while the customer still has paid days left, then switch
// renewal off. If a lease ends early (device offline, renewal refused), the customer gets the
// unused whole days back.
Schedule::call(function () {
    $bm = app(\App\Services\Proxy\BigMamaService::class);
    if (! $bm->isEnabled()) return;

    $subs = \App\Models\ProxySubscription::where('provider', 'bigmama')
        ->where('status', 'active')
        ->whereNotNull('expires_at')
        ->where('expires_at', '>', now())
        ->with(['user', 'serviceOrder'])
        ->get();
    if ($subs->isEmpty()) return;

    $leases = collect($bm->allLeases())->keyBy('id'); // throws on failure, so nothing below runs on a bad fetch

    // If most live proxies are missing from BigMama's list, suspect the API, not the devices: refund nothing.
    $missing = $subs->filter(fn ($s) => ! $leases->has((string) $s->provider_subscription_id))->count();
    $suspicious = $missing > 3 && $missing > $subs->count() / 2;
    if ($suspicious) {
        \Illuminate\Support\Facades\Log::error('bigmama.guard.lease_list_suspicious', ['missing' => $missing, 'active' => $subs->count()]);
    }

    foreach ($subs as $sub) {
        $leaseId = (string) $sub->provider_subscription_id;
        $lease   = $leases->get($leaseId);
        $config  = (array) $sub->config;
        $until   = $lease && ! empty($lease['until']) ? \Illuminate\Support\Carbon::parse($lease['until']) : null;

        if ($lease && $until && $until->gt(now()->subMinutes(5))) {
            // Renew again only if this lease ends more than an hour before the paid period does.
            $want = $until->lt($sub->expires_at->copy()->subHour());
            if ((bool) ($lease['autoRenew'] ?? false) !== $want) {
                try {
                    $bm->setAutoRenew($leaseId, $want);
                    $config['auto_renew'] = $want;
                    $sub->update(['config' => $config, 'auto_renew' => $want]);
                } catch (\Throwable $e) {
                    \Illuminate\Support\Facades\Log::warning('bigmama.guard.autorenew_failed', ['lease' => $leaseId, 'error' => $e->getMessage()]);
                }
            }
            continue;
        }

        // The lease is gone or over. Ignore brand-new subscriptions (listing can lag).
        if ($suspicious) continue;
        if ($sub->provisioned_at && $sub->provisioned_at->gt(now()->subMinutes(30))) continue;

        $daysLeft   = (int) floor(now()->diffInMinutes($sub->expires_at) / 1440);
        $paidMinor  = (int) ($config['amount_minor'] ?? $sub->serviceOrder?->amount_minor ?? 0);
        $paidDays   = max(1, (int) $sub->duration_days);
        $refund     = $daysLeft > 0 && $paidMinor > 0 ? intdiv($paidMinor * $daysLeft, $paidDays) : 0;

        \Illuminate\Support\Facades\DB::transaction(function () use ($sub, $config, $refund, $daysLeft) {
            if ($refund > 0 && $sub->user) {
                $wallets = app(\App\Services\Wallet\WalletService::class);
                $wallets->fundFromPayment(
                    wallet:          $wallets->getOrCreate($sub->user, 'USD'),
                    amount:          \App\Support\Money::minor($refund, 'USD'),
                    cashAccountCode: \App\Services\Ledger\ChartOfAccounts::SUSPENSE,
                    idempotencyKey:  'bigmama_early_end:' . $sub->public_id . ':' . $sub->provider_subscription_id,
                    description:     "Refund: proxy ended early ({$daysLeft} unused day" . ($daysLeft === 1 ? '' : 's') . ')',
                );
            }
            $config['ended_early_at'] = now()->toISOString();
            $config['refund_minor']   = $refund;
            $sub->update(['status' => 'expired', 'config' => $config, 'auto_renew' => false]);
        });

        \Illuminate\Support\Facades\Log::warning('bigmama.guard.lease_ended_early', [
            'subscription' => $sub->public_id, 'lease' => $leaseId, 'days_left' => $daysLeft, 'refund_minor' => $refund,
        ]);
        if ($sub->user) {
            \App\Support\UserNotify::send($sub->user, 'order_refunded', 'Proxy ended early',
                $refund > 0
                    ? 'Your BigMama proxy went offline before your paid days ended, so the unused days were refunded to your wallet.'
                    : 'Your BigMama proxy went offline before the end of its paid day.',
                ['subscription_id' => $sub->public_id]);
        }
    }
})->everyTenMinutes()->name('bigmama-lease-guard')->onOneServer()->withoutOverlapping();

// Exchange rates: refresh hourly so top-ups, bills and ruble-priced costs follow the market.
Schedule::call(fn () => \App\Support\Fx::refresh())
    ->hourly()->name('fx-refresh')->onOneServer()->withoutOverlapping();

// One-off: create the beneficiaries table (no shell access on the host to run migrations).
Schedule::call(function () {
    // The default log only keeps errors, so report through the payments log (keeps info).
    $log = \Illuminate\Support\Facades\Log::channel('payments');
    if (\Illuminate\Support\Facades\Schema::hasTable('beneficiaries')) {
        if (\Illuminate\Support\Facades\Cache::add('beneficiaries:table_ready_logged', 1, 60 * 60 * 24 * 30)) {
            $log->info('beneficiaries.table_ready');
        }
        return;
    }
    \Illuminate\Support\Facades\Artisan::call('migrate', [
        '--path'  => 'database/migrations/2026_12_23_000001_create_beneficiaries_table.php',
        '--force' => true,
    ]);
    $log->info('beneficiaries.migrate', ['output' => trim(\Illuminate\Support\Facades\Artisan::output())]);
})->everyMinute()->name('ensure-beneficiaries-table')->onOneServer()->withoutOverlapping();

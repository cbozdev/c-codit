<?php

namespace App\Console\Commands;

use App\Models\ServiceOrder;
use App\Services\Wallet\WalletService;
use App\Support\Audit;
use App\Support\Money;
use App\Services\Ledger\ChartOfAccounts;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class AutoCancelExpiredOrders extends Command
{
    protected $signature   = 'orders:auto-cancel-expired';
    protected $description = 'Auto-cancel and refund SMS number orders whose time expired without receiving a code';

    private const SHORT_TERM_PROVIDERS = [
        '5sim', 'smsactivate', 'smsman', 'smspool', 'pvadeals', 'textverified',
    ];

    public function handle(WalletService $wallets): int
    {
        // Short-term (activation) numbers whose window has passed with no code.
        // service_orders has no expires_at column; the expiry lives in delivery.expires_at.
        // Long-term rentals (LTR / TextVerified rentals) are never refunded at the end of
        // their term: the customer had the number for the whole period.
        $orders = ServiceOrder::whereIn('status', ['pending', 'provisioning', 'completed'])
            ->whereNull('refunded_at')
            ->where('created_at', '>', now()->subDays(3))
            ->whereHas('service', fn ($q) => $q->whereIn('provider', self::SHORT_TERM_PROVIDERS))
            ->with(['service', 'transaction'])
            ->get()
            ->filter(function ($o) {
                $d = (array) ($o->delivery ?? []);
                if (! empty($d['sms_code']) || ! empty($d['had_code'])) return false;
                if (($d['number_type'] ?? '') === 'LTR' || ($d['type'] ?? '') === 'rental') return false;
                if (empty($d['expires_at'])) return false;
                try {
                    return \Illuminate\Support\Carbon::parse($d['expires_at'])->addMinutes(2)->isPast();
                } catch (\Throwable) {
                    return false;
                }
            });

        foreach ($orders as $order) {
            try {
                // Last check before refunding: a code may have arrived while nobody had
                // the order page open (polling stops when the page closes).
                // PVADeals: any SMS on the number means PVADeals keeps the charge, so never refund;
                // show the customer the text even when it has no numeric code.
                if (($order->service->provider ?? '') === 'pvadeals' && $order->provider_order_id) {
                    $pva  = app(\App\Services\Sms\PvaDealsService::class);
                    $data = $pva->getRequest((string) $order->provider_order_id);
                    $text = $data ? $pva->latestSmsText($data) : null;
                    if ($text) {
                        $order->update(['delivery' => array_merge((array) $order->delivery, array_filter([
                            'sms_code' => $pva->codeFromRequest($data),
                            'sms_text' => $text,
                            'had_code' => true,
                        ]))]);
                        Log::info('orders.sms_found_before_cancel', ['order' => $order->public_id]);
                        continue;
                    }
                }
                if ($code = $this->lastCodeCheck($order)) {
                    $order->update(['delivery' => array_merge((array) $order->delivery, ['sms_code' => $code])]);
                    Audit::log('service.code_received', $order);
                    Log::info('orders.code_found_before_cancel', ['order' => $order->public_id]);
                    continue;
                }
                $this->cancelOrder($order, $wallets);
                Log::info('orders.auto_cancelled', ['order' => $order->public_id]);
            } catch (\Throwable $e) {
                Log::warning('orders.auto_cancel_failed', [
                    'order' => $order->public_id,
                    'error' => $e->getMessage(),
                ]);
            }
        }

        return 0;
    }

    private function lastCodeCheck(ServiceOrder $order): ?string
    {
        if (! $order->provider_order_id || $order->status !== 'completed') return null;
        try {
            $id = (string) $order->provider_order_id;
            return match ($order->service->provider ?? '') {
                '5sim'         => app(\App\Services\Sms\FiveSimService::class)->fetchCode($id),
                'smsactivate'  => app(\App\Services\Sms\SmsActivateService::class)->fetchCode($id),
                'smsman'       => app(\App\Services\Sms\SmsManService::class)->fetchCode($id),
                'smspool'      => app(\App\Services\Sms\SmsPoolService::class)->fetchCode($id),
                'pvadeals'     => app(\App\Services\Sms\PvaDealsService::class)->fetchCode($id),
                'textverified' => app(\App\Services\Sms\TextVerifiedService::class)->fetchCode($id),
                default        => null,
            };
        } catch (\Throwable) {
            return null;
        }
    }

    private function cancelOrder(ServiceOrder $order, WalletService $wallets, string $reason = 'Number expired, no code received'): void
    {
        // Cancel with provider (best-effort)
        try {
            if ($order->provider_order_id) {
                $provider = $order->service->provider ?? '';
                match ($provider) {
                    '5sim'                => app(\App\Services\Sms\FiveSimService::class)->cancel($order->provider_order_id),
                    'smsactivate'         => app(\App\Services\Sms\SmsActivateService::class)->cancel($order->provider_order_id),
                    'smsman'              => app(\App\Services\Sms\SmsManService::class)->cancel($order->provider_order_id),
                    'smspool'             => app(\App\Services\Sms\SmsPoolService::class)->cancel($order->provider_order_id),
                    'pvadeals'            => app(\App\Services\Sms\PvaDealsService::class)->cancel($order->provider_order_id),
                    'textverified'        => app(\App\Services\Sms\TextVerifiedService::class)->cancel($order->provider_order_id),
                    'textverified_rental' => app(\App\Services\Sms\TextVerifiedService::class)->cancelRental($order->provider_order_id),
                    default               => null,
                };
            }
        } catch (\Throwable $e) {
            Log::warning('orders.auto_cancel.provider_failed', [
                'order'    => $order->public_id,
                'provider' => $order->service->provider ?? '?',
                'error'    => $e->getMessage(),
            ]);
        }

        // Refund wallet
        $holdTx = $order->transaction;
        if (! $holdTx) {
            return;
        }

        DB::transaction(function () use ($wallets, $holdTx, $order, $reason) {
            // Lock the order so a customer's own cancel at the same moment can't refund twice.
            $locked = \App\Models\ServiceOrder::whereKey($order->id)->lockForUpdate()->first();
            if (! $locked || $locked->refunded_at || $locked->status === 'refunded') {
                return;
            }
            $freshTx   = $holdTx->fresh();
            $statusStr = $freshTx->status instanceof \BackedEnum
                ? $freshTx->status->value
                : (string) $freshTx->status;

            if ($statusStr === 'processing') {
                $wallets->refundSuspense(
                    $freshTx,
                    'auto_cancel:' . $order->public_id,
                    $reason,
                );
            } else {
                $wallet = $freshTx->wallet;
                $amount = Money::minor($freshTx->amount_minor, $freshTx->currency);
                $wallets->fundFromPayment(
                    wallet:           $wallet,
                    amount:           $amount,
                    cashAccountCode:  ChartOfAccounts::SUSPENSE,
                    idempotencyKey:   'auto_cancel:' . $order->public_id,
                    description:      'Refund: ' . $reason,
                );
            }

            $order->update([
                'status'         => 'refunded',
                'failure_reason' => $reason,
                'refunded_at'    => now(),
            ]);
        });

        Audit::log('service.auto_cancelled', $order);
    }
}

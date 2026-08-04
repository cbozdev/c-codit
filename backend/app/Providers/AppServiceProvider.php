<?php

namespace App\Providers;

use App\Services\Ledger\ChartOfAccounts;
use App\Services\Ledger\LedgerService;
use App\Services\Payment\FlutterwaveService;
use App\Services\Payment\NowPaymentsService;
use App\Services\Payment\PaymentOrchestrator;
use App\Services\ServicePurchaseService;
use App\Services\Sms\FiveSimService;
use App\Services\Sms\SmsActivateService;
use App\Services\Sms\SmsManService;
use App\Services\Wallet\WalletService;
use App\Models\ServiceConfig;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        foreach ([
            LedgerService::class, ChartOfAccounts::class, WalletService::class,
            FlutterwaveService::class, NowPaymentsService::class, PaymentOrchestrator::class,
            FiveSimService::class, SmsActivateService::class, SmsManService::class,
            \App\Services\FlutterwaveBillsService::class,
            \App\Services\GiftCardService::class,
            \App\Services\Esim\AiraloService::class,
            ServicePurchaseService::class,
            \App\Services\Proxy\BigMamaService::class,
        ] as $class) {
            $this->app->singleton($class);
        }
    }

    public function boot(): void
    {
        if ($url = env('DATABASE_URL')) {
            $parts = parse_url($url);
            if ($parts) {
                config([
                    'database.connections.pgsql.host'     => $parts['host']     ?? '127.0.0.1',
                    'database.connections.pgsql.port'     => $parts['port']     ?? 5432,
                    'database.connections.pgsql.database' => ltrim($parts['path'] ?? '', '/'),
                    'database.connections.pgsql.username' => $parts['user']     ?? 'postgres',
                    'database.connections.pgsql.password' => isset($parts['pass']) ? urldecode($parts['pass']) : '',
                ]);
            }
        }

        if ($url = env('REDIS_URL')) {
            $parts = parse_url($url);
            if ($parts) {
                foreach (['default', 'cache'] as $conn) {
                    config([
                        "database.redis.{$conn}.host"     => $parts['host'] ?? '127.0.0.1',
                        "database.redis.{$conn}.port"     => $parts['port'] ?? 6379,
                        "database.redis.{$conn}.password" => isset($parts['pass']) ? urldecode($parts['pass']) : null,
                    ]);
                }
            }
        }

        Schema::defaultStringLength(191);

        // Fall back to database queue if Redis is unavailable (shared hosting)
        try {
            if (config('queue.default') === 'redis') {
                \Illuminate\Support\Facades\Redis::connection()->ping();
            }
        } catch (\Throwable) {
            config(['queue.default' => 'database']);
        }

        // Load API keys stored in the DB and override config() values at runtime
        try {
            if (Schema::hasTable('service_configs')) {
                ServiceConfig::all()->each(function (ServiceConfig $row): void {
                    $val = $row->getDecryptedValue();
                    if ($val !== null) {
                        config([ServiceConfig::configPath($row->group, $row->key) => $val]);
                    }
                });
            }
        } catch (\Throwable) {
            // DB not ready (e.g. during initial migration) — skip silently
        }

        ResetPassword::createUrlUsing(function ($notifiable, string $token): string {
            $frontend = rtrim((string) config('app.frontend_url'), '/');
            return $frontend . '/reset-password?token=' . $token . '&email=' . urlencode($notifiable->getEmailForPasswordReset());
        });

        // Register Resend HTTP transport (bypasses SMTP limitations)
        Mail::extend('resend', function () {
            return new \App\Mail\ResendTransport(
                (string) config('services.resend.api_key', env('MAIL_PASSWORD'))
            );
        });

        $this->configureRateLimiting();
    }

    private function configureRateLimiting(): void
    {
        RateLimiter::for('api',
            fn (Request $r) => Limit::perMinute(120)->by($r->user()?->id ?: $r->ip()));
        RateLimiter::for('auth',
            fn (Request $r) => Limit::perMinute(10)->by($r->ip()));
        RateLimiter::for('payments',
            fn (Request $r) => Limit::perMinute(20)->by($r->user()?->id ?: $r->ip()));
        RateLimiter::for('services',
            fn (Request $r) => Limit::perMinute(30)->by($r->user()?->id ?: $r->ip()));
        RateLimiter::for('webhooks',
            fn (Request $r) => Limit::perMinute(600)->by($r->ip()));
    }
}

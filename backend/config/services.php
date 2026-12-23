<?php

return [
    'mailgun' => [
        'domain'   => env('MAILGUN_DOMAIN'),
        'secret'   => env('MAILGUN_SECRET'),
        'endpoint' => env('MAILGUN_ENDPOINT', 'api.mailgun.net'),
        'scheme'   => 'https',
    ],

    'postmark' => ['token' => env('POSTMARK_TOKEN')],

    'ses' => [
        'key'    => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'flutterwave' => [
        'public_key'     => env('FLUTTERWAVE_PUBLIC_KEY'),
        'secret_key'     => env('FLUTTERWAVE_SECRET_KEY'),
        'encryption_key' => env('FLUTTERWAVE_ENCRYPTION_KEY'),
        'webhook_secret' => env('FLUTTERWAVE_WEBHOOK_SECRET'),
        'base_url'       => env('FLUTTERWAVE_BASE_URL', 'https://api.flutterwave.com/v3'),
    ],

    'nowpayments' => [
        'api_key'    => env('NOWPAYMENTS_API_KEY'),
        'ipn_secret' => env('NOWPAYMENTS_IPN_SECRET'),
        'base_url'   => env('NOWPAYMENTS_BASE_URL', 'https://api.nowpayments.io/v1'),
    ],

    'fivesim' => [
        'api_key'  => env('FIVESIM_API_KEY'),
        'base_url' => env('FIVESIM_BASE_URL', 'https://5sim.net/v1'),
    ],

    'smsactivate' => [
        'api_key'  => env('SMSACTIVATE_API_KEY'),
        'base_url' => env('SMSACTIVATE_BASE_URL', 'https://api.sms-activate.org/stubs/handler_api.php'),
    ],

    'smsman' => [
        'api_key' => env('SMSMAN_API_KEY'),
    ],

    'smspool' => [
        'api_key' => env('SMSPOOL_API_KEY'),
    ],

    'pvadeals' => [
        'api_key' => env('PVADEALS_API_KEY'),
    ],

    'textverified' => [
        'api_key'        => env('TEXTVERIFIED_API_KEY'),
        'webhook_secret' => env('TEXTVERIFIED_WEBHOOK_SECRET'),
        'proxy_url'      => env('TEXTVERIFIED_PROXY_URL'),    // Cloudflare Worker URL
        'proxy_secret'   => env('TEXTVERIFIED_PROXY_SECRET'), // X-Proxy-Secret value
    ],

    'google' => [
        'client_id'     => env('GOOGLE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLIENT_SECRET'),
    ],

    'apple' => [
        'client_id' => env('APPLE_CLIENT_ID'), // Apple Service ID e.g. com.yourcompany.app
    ],

    'resend' => [
        'api_key' => env('RESEND_API_KEY', env('MAIL_PASSWORD')),
    ],

    'airalo' => [
        'client_id'     => env('AIRALO_CLIENT_ID'),
        'client_secret' => env('AIRALO_CLIENT_SECRET'),
        'base_url'      => env('AIRALO_BASE_URL', 'https://www.airalo.com/api/v2'),
    ],

    'celitech' => [
        'client_id'     => env('CELITECH_CLIENT_ID'),
        'client_secret' => env('CELITECH_CLIENT_SECRET'),
    ],

    'bnesim' => [
        'api_key'  => env('BNESIM_API_KEY'),
        'base_url' => env('BNESIM_BASE_URL', 'https://api.bnesim.com/v1'),
    ],

    'decodo' => [
        'api_key'          => env('DECODO_API_KEY'),
        'username'         => env('DECODO_USERNAME'),
        'password'         => env('DECODO_PASSWORD'),
        'enabled'          => (bool) env('DECODO_ENABLED', true),
        'sub_user_id'      => env('DECODO_SUB_USER_ID'),
        'isp_sub_user_id'  => env('DECODO_ISP_SUB_USER_ID'),
        'unsupported_types'=> [],
    ],

    'brightdata' => [
        'api_key'          => env('BRIGHTDATA_API_KEY'),
        'customer_id'      => env('BRIGHTDATA_CUSTOMER_ID'),
        'enabled'          => (bool) env('BRIGHTDATA_ENABLED', true),
        'unsupported_types'=> [],
    ],

    'proxyempire' => [
        'api_token'        => env('PROXYEMPIRE_API_TOKEN'),
        'enabled'          => (bool) env('PROXYEMPIRE_ENABLED', false),
        'unsupported_types'=> [],
    ],

    'bigmama' => [
        'email'    => env('BIGMAMA_EMAIL'),
        'password' => env('BIGMAMA_PASSWORD'),
        'enabled'  => (bool) env('BIGMAMA_ENABLED', false),
    ],

    'proxy' => [
        'provider_priority' => array_filter(explode(',', env('PROXY_PROVIDER_PRIORITY', 'decodo,proxyempire'))),
        'trial_enabled'     => (bool) env('PROXY_TRIAL_ENABLED', true),
    ],

    'smmpanel' => [
        'url' => env('SMM_PANEL_URL'),
        'key' => env('SMM_PANEL_KEY'),
    ],

    'smm_accounts_panel' => [
        'url' => env('SMM_ACCOUNTS_PANEL_URL'),
        'key' => env('SMM_ACCOUNTS_PANEL_KEY'),
    ],

    'reloadly' => [
        'client_id'     => env('RELOADLY_CLIENT_ID'),
        'client_secret' => env('RELOADLY_CLIENT_SECRET'),
        'sandbox'       => (bool) env('RELOADLY_SANDBOX', false),
    ],

    'platform' => [
        'base_currency'      => env('PLATFORM_BASE_CURRENCY', 'USD'),
        'markup_percent'     => (float) env('PLATFORM_MARKUP_PERCENT', 15),
        'wallet_max_balance' => (int) env('WALLET_MAX_BALANCE', 1_000_000),
        'daily_debit_limit'  => (int) env('WALLET_DAILY_DEBIT_LIMIT', 50_000),
        'rub_usd_rate'       => (float) env('PLATFORM_RUB_USD_RATE', 0.011),
        // "NGN per 1 USD"  e.g. 1600 means 1 USD = ₦1,600.
        // Formula: NGN_kobo ÷ rate = USD_cents  |  USD_cents × rate = NGN_kobo
        'ngn_usd_rate'       => (float) env('PLATFORM_NGN_USD_RATE', 1600), // fallback only: live rates come from App\Support\Fx
        'fx_margin_percent'  => (float) env('PLATFORM_FX_MARGIN_PERCENT', 2),
    ],
];

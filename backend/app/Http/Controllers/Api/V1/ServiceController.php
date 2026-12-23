<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\ServiceOrderResource;
use App\Http\Resources\ServiceResource;
use App\Models\Service;
use App\Models\ServiceOrder;
use App\Services\GiftCardService;
use App\Services\ServicePurchaseService;
use App\Services\Sms\ServiceUnavailableException;
use App\Support\ApiResponse;
use Illuminate\Http\Request;

class ServiceController extends Controller
{
    public function __construct(
        private readonly ServicePurchaseService $purchases,
        private readonly GiftCardService        $giftCards,
    ) {}

    public function index()
    {
        $services = Service::where('is_active', true)
            ->orderBy('category')
            ->orderBy('name')
            ->get();
        return ApiResponse::ok(ServiceResource::collection($services));
    }

    public function show(string $code)
    {
        $service = Service::where('code', $code)->firstOrFail();
        return ApiResponse::ok(new ServiceResource($service));
    }

    /**
     * Unified purchase endpoint — handles virtual numbers, utility bills, gift cards.
     */
    public function purchase(Request $request)
    {
        $request->validate([
            'service_code'    => ['required', 'string', 'exists:services,code'],
            // Virtual number fields
            'service'         => ['nullable', 'string', 'max:40'],
            'country'         => ['nullable', 'string', 'max:20'],
            'area_code'       => ['nullable', 'string', 'max:10'],
            // Utility bill fields
            'amount'          => ['nullable', 'numeric', 'min:1', 'max:1000000'],
            'network'         => ['nullable', 'string', 'max:30'],
            'phone_number'    => ['nullable', 'string', 'max:20'],
            'meter_number'    => ['nullable', 'string', 'max:30'],
            'smartcard_number'=> ['nullable', 'string', 'max:30'],
            'plan'            => ['nullable', 'string', 'max:50'],
            'plan_code'       => ['nullable', 'string', 'max:20'],
            'biller_code'     => ['nullable', 'string', 'max:20'],
            // Gift card fields
            'denomination'         => ['nullable', 'numeric', 'min:1', 'max:500'],
            'reloadly_product_id'  => ['nullable', 'integer', 'min:1'],
            'recipient_email'      => ['nullable', 'email', 'max:150'],
            'receipt_email'        => ['nullable', 'email:rfc', 'max:150'],
            'save_beneficiary'     => ['nullable', 'boolean'],
            'beneficiary_label'    => ['nullable', 'string', 'max:80'],
            // eSIM fields
            'package_id'      => ['nullable', 'string', 'max:120'],
            // SMM fields
            'smm_service_id'  => ['nullable', 'integer', 'min:1'],
            'link'            => ['nullable', 'string', 'max:500'],
            'quantity'        => ['nullable', 'integer', 'min:1', 'max:10000000'],
        ]);

        $service = Service::where('code', $request->input('service_code'))
            ->where('is_active', true)
            ->firstOrFail();

        $idempotencyKey = (string) $request->header('Idempotency-Key', \Illuminate\Support\Str::uuid());

        try {
            $order = $this->purchases->purchase(
                user: $request->user(),
                service: $service,
                request: $request->except(['service_code', 'save_beneficiary', 'beneficiary_label']),
                idempotencyKey: $idempotencyKey,
            );
        } catch (ServiceUnavailableException $e) {
            return ApiResponse::fail($e->getMessage(), null, 409);
        } catch (\InvalidArgumentException $e) {
            return ApiResponse::fail($e->getMessage(), null, 422);
        } catch (\App\Services\Ledger\InsufficientFundsException $e) {
            return ApiResponse::fail('Insufficient wallet balance. Please top up first.', null, 402);
        } catch (\Illuminate\Http\Client\ConnectionException $e) {
            return ApiResponse::fail('Provider is temporarily unreachable. Please try again in a moment.', null, 503);
        } catch (\RuntimeException $e) {
            \Log::error('service.purchase.runtime_error', [
                'service'   => $request->input('service_code'),
                'error'     => $e->getMessage(),
                'user'      => $request->user()->id,
            ]);
            // For Flutterwave bill errors the message is directly from their API
            // and is always user-readable (e.g. "This item is not available",
            // "Invalid customer", "Please select a plan first").
            // Surface it instead of the generic fallback.
            $msg = $e->getMessage();
            if (str_contains($msg, 'Flutterwave Bills')) {
                $userMsg = preg_replace('/^Flutterwave Bills (API error|failed): /i', '', $msg);
                return ApiResponse::fail($userMsg, null, 422);
            }
            return ApiResponse::fail('Service is temporarily unavailable. Your wallet has been refunded. Please try again later.', null, 503);
        } catch (\Exception $e) {
            \Log::error('service.purchase.unexpected_error', [
                'service' => $request->input('service_code'),
                'error'   => $e->getMessage(),
                'class'   => get_class($e),
                'user'    => $request->user()->id,
            ]);
            return ApiResponse::fail('Service is temporarily unavailable. Please try again.', null, 503);
        }

        if ($request->boolean('save_beneficiary')) {
            \App\Models\Beneficiary::rememberFromOrder($request->user(), $order, (string) $service->code, $request->input('beneficiary_label'));
        }

        $order->loadMissing('service');
        return ApiResponse::ok(new ServiceOrderResource($order), 'Order placed successfully.');
    }

    // Keep old method as alias for backward compatibility
    public function purchaseVirtualNumber(Request $request)
    {
        return $this->purchase($request);
    }

    /** POST /services/virtual-number/purchase-ltr */
    public function purchaseLtrVirtualNumber(Request $request)
    {
        $request->validate([
            'service_code' => ['required', 'string', 'exists:services,code'],
            'service'      => ['required', 'string', 'max:80'],
            'duration'     => ['required', 'integer', 'in:3,7,14,28,30'],
            'country'      => ['nullable', 'string', 'in:US,GB,us,gb'],
            'area_code'    => ['nullable', 'string', 'max:10'],
        ]);

        $service = Service::where('code', $request->input('service_code'))
            ->where('provider', 'pvadeals')
            ->where('is_active', true)
            ->firstOrFail();

        $idempotencyKey = (string) $request->header('Idempotency-Key', \Illuminate\Support\Str::uuid());

        try {
            $order = $this->purchases->purchaseLtrVirtualNumber(
                user: $request->user(),
                service: $service,
                request: $request->only(['service', 'duration', 'country', 'area_code']),
                idempotencyKey: $idempotencyKey,
            );
        } catch (ServiceUnavailableException $e) {
            return ApiResponse::fail($e->getMessage(), null, 409);
        } catch (\App\Services\Ledger\InsufficientFundsException $e) {
            return ApiResponse::fail('Insufficient wallet balance. Please top up first.', null, 402);
        } catch (\Throwable $e) {
            \Log::error('ltr.purchase.error', [
                'class' => get_class($e),
                'error' => $e->getMessage(),
                'file'  => $e->getFile() . ':' . $e->getLine(),
            ]);
            return ApiResponse::fail('Service temporarily unavailable. Please try again.', null, 503);
        }

        return ApiResponse::ok(new ServiceOrderResource($order), 'LTR number purchased.');
    }

    /** POST /orders/{id}/reuse */
    public function reuseNumber(Request $request, string $publicId)
    {
        $order = ServiceOrder::where('public_id', $publicId)
            ->where('user_id', $request->user()->id)
            ->firstOrFail();

        $delivery = (array) ($order->delivery ?? []);

        if (! ($delivery['allow_reuse'] ?? false)) {
            return ApiResponse::fail('This number cannot be reused right now.', null, 422);
        }

        try {
            $result = app(\App\Services\Sms\PvaDealsService::class)->reuse($order->provider_order_id);
            $order->update([
                'delivery' => array_merge($delivery, [
                    'allow_reuse'   => $result['allow_reuse'],
                    'reuse_counter' => $result['reuse_counter'],
                    'expires_at'    => $result['expires_at'] ?? $delivery['expires_at'],
                    'sms_code'      => null,
                    // A reused number has already delivered at least one code,
                    // so it must never become refundable again.
                    'had_code'      => true,
                ]),
            ]);
            return ApiResponse::ok(['allow_reuse' => $result['allow_reuse']], 'Number reused, waiting for new SMS.');
        } catch (\Throwable $e) {
            return ApiResponse::fail($e->getMessage(), null, 422);
        }
    }

    /** POST /orders/{id}/toggle-auto-renew */
    public function togglePvaAutoRenew(Request $request, string $publicId)
    {
        $order = ServiceOrder::where('public_id', $publicId)
            ->where('user_id', $request->user()->id)
            ->firstOrFail();

        $delivery = (array) ($order->delivery ?? []);

        if (($delivery['number_type'] ?? '') !== 'LTR') {
            return ApiResponse::fail('Auto-renew is only for LTR numbers.', null, 422);
        }

        try {
            $want   = ! (bool) ($delivery['auto_renew_enable'] ?? false);
            $result = app(\App\Services\Sms\PvaDealsService::class)->toggleAutoRenew($order->provider_order_id, $want);
            $order->update([
                'delivery' => array_merge($delivery, [
                    'auto_renew_enable' => $result['auto_renew_enable'],
                    'expires_at'        => $result['expires_at'] ?? $delivery['expires_at'],
                ]),
            ]);
            $msg = $result['auto_renew_enable'] ? 'Auto-renew enabled.' : 'Auto-renew disabled.';
            return ApiResponse::ok(['auto_renew_enable' => $result['auto_renew_enable']], $msg);
        } catch (\Throwable $e) {
            return ApiResponse::fail($e->getMessage(), null, 422);
        }
    }

    /**
     * List Reloadly gift card products.
     * GET /services/giftcard-products?country=US
     */
    public function giftCardProducts(Request $request)
    {
        $request->validate(['country' => ['nullable', 'string', 'size:2']]);
        $country = strtoupper($request->input('country', 'US'));

        try {
            $products = $this->giftCards->getProducts($country);
            return ApiResponse::ok($products);
        } catch (\Throwable $e) {
            \Log::warning('giftcards.catalog_failed', ['error' => $e->getMessage()]); return ApiResponse::fail('Gift cards are temporarily unavailable. Please try again later.', null, 503);
        }
    }

    /**
     * Get denominations for a specific Reloadly product.
     * GET /services/giftcard-products/{id}
     */
    public function giftCardProduct(Request $request, int $id)
    {
        try {
            $product = $this->giftCards->getProduct($id);
            return ApiResponse::ok($product);
        } catch (\Throwable $e) {
            return ApiResponse::fail('Could not load gift card details: ' . $e->getMessage(), null, 503);
        }
    }

    /**
     * List available eSIM packages for the plan selector.
     * GET /services/esim-packages?type=global|local&country=US&provider=airalo|celitech|bnesim
     */
    public function esimPackages(Request $request)
    {
        $request->validate([
            'type'     => ['nullable', 'in:local,global,regional'],
            'country'  => ['nullable', 'string', 'size:2'],
            'provider' => ['nullable', 'in:airalo,celitech,bnesim'],
        ]);

        $provider = $request->input('provider', 'airalo');
        $type     = $request->input('type', 'global');
        $country  = $request->input('country') ? strtoupper($request->input('country')) : null;

        // Map provider → service code for markup lookup
        $serviceCodeMap = [
            'airalo'   => 'esim_travel',
            'celitech' => 'esim_celitech',
            'bnesim'   => 'esim_bnesim',
        ];
        $serviceCode = $serviceCodeMap[$provider] ?? 'esim_travel';
        $svc    = \App\Models\Service::where('code', $serviceCode)->first();
        $markup = $svc ? ((float) ($svc->markup_percent ?? 15)) : 15;

        try {
            $packages = match ($provider) {
                'celitech' => $this->getCelitechPackages($type, $country, $markup),
                'bnesim'   => $this->getBnesimPackages($type, $country, $markup),
                default    => $this->getAiraloPackages($type, $country, $markup),
            };

            return ApiResponse::ok($packages);
        } catch (\Throwable $e) {
            \Log::warning('esim.catalog_failed', ['error' => $e->getMessage()]); return ApiResponse::fail('eSIM plans are temporarily unavailable. Please try again later.', null, 503);
        }
    }

    private function getAiraloPackages(string $type, ?string $country, float $markup): array
    {
        $airalo   = app(\App\Services\Esim\AiraloService::class);
        $packages = $airalo->getPackages($type, $country);
        return array_map(function (array $pkg) use ($markup) {
            $base = (float) ($pkg['price'] ?? $pkg['net_price'] ?? 0);
            return [
                'package_id' => $pkg['id'] ?? $pkg['package_id'] ?? $pkg['slug'],
                'title'      => $pkg['title'] ?? ($pkg['data'] . ' – ' . $pkg['day'] . ' day' . ($pkg['day'] > 1 ? 's' : '')),
                'data'       => $pkg['data'] ?? null,
                'days'       => (int) ($pkg['day'] ?? $pkg['validity'] ?? 0),
                'base_price' => $base,
                'price'      => round($base * (1 + $markup / 100), 2),
                'countries'  => collect($pkg['operators'] ?? [])->pluck('countries')->flatten(1)->pluck('title')->unique()->values()->all(),
                'operator'   => $pkg['operators'][0]['title'] ?? null,
                'provider'   => 'airalo',
            ];
        }, $packages);
    }

    private function getCelitechPackages(string $type, ?string $country, float $markup): array
    {
        $celitech = app(\App\Services\Esim\CelitechService::class);
        $packages = $celitech->getPackages($type === 'local' ? $country : null);
        return array_map(function (array $pkg) use ($markup) {
            $base = (float) ($pkg['price'] ?? $pkg['retailPrice'] ?? 0);
            $gb   = $pkg['dataLimitInBytes'] ?? 0;
            $gb   = $gb > 0 ? round($gb / 1073741824, 1) . ' GB' : ($pkg['data'] ?? 'Unknown');
            return [
                'package_id' => $pkg['id'],
                'title'      => ($pkg['destination'] ?? 'Global') . ' – ' . $gb . ' / ' . ($pkg['duration'] ?? $pkg['validity'] ?? 0) . ' days',
                'data'       => $gb,
                'days'       => (int) ($pkg['duration'] ?? $pkg['validity'] ?? 0),
                'base_price' => $base,
                'price'      => round($base * (1 + $markup / 100), 2),
                'countries'  => isset($pkg['destination']) ? [$pkg['destination']] : [],
                'operator'   => $pkg['destination'] ?? 'Global',
                'provider'   => 'celitech',
            ];
        }, $packages);
    }

    private function getBnesimPackages(string $type, ?string $country, float $markup): array
    {
        $bnesim   = app(\App\Services\Esim\BnesimService::class);
        $packages = $bnesim->getPackages($type === 'local' ? $country : null);
        return array_map(function (array $pkg) use ($markup) {
            $base = (float) ($pkg['price'] ?? 0);
            return [
                'package_id' => (string) ($pkg['id'] ?? $pkg['product_id']),
                'title'      => $pkg['name'] ?? $pkg['title'] ?? 'eSIM Plan',
                'data'       => $pkg['data'] ?? $pkg['data_amount'] ?? null,
                'days'       => (int) ($pkg['duration'] ?? $pkg['validity'] ?? $pkg['days'] ?? 0),
                'base_price' => $base,
                'price'      => round($base * (1 + $markup / 100), 2),
                'countries'  => $pkg['countries'] ?? [],
                'operator'   => $pkg['operator'] ?? $pkg['network'] ?? null,
                'provider'   => 'bnesim',
            ];
        }, $packages);
    }

    /**
     * SMM service catalog — boost or accounts, optionally filtered by platform.
     * GET /services/smm-catalog?category=smm_boost|smm_accounts&platform=instagram
     */
    public function smmCatalog(\Illuminate\Http\Request $request)
    {
        $request->validate([
            'category' => ['nullable', 'in:smm_boost,smm_accounts'],
            'platform' => ['nullable', 'string', 'max:30'],
        ]);

        $category = $request->input('category', 'smm_boost');
        $platform = $request->input('platform');

        $svc    = \App\Models\Service::where('code', $category)->first();
        $markup = $svc ? (float) ($svc->markup_percent ?? 15) : 15;

        try {
            $panel   = \App\Services\Smm\SmmPanelService::forCategory($category);
            $catalog = $panel->getCatalog($category, $platform, $markup);
            return ApiResponse::ok($catalog);
        } catch (\Throwable $e) {
            return ApiResponse::fail('Could not load SMM catalog: ' . $e->getMessage(), null, 503);
        }
    }

    /**
     * List available countries + prices for a virtual number provider/service.
     * GET /services/virtual-number-prices?provider=5sim|smsactivate&service=telegram
     */
    public function pvaDealsCatalog()
    {
        try {
            $pva     = app(\App\Services\Sms\PvaDealsService::class);
            $catalog = $pva->getPublicCatalog();
            // All-services rentals with our markup, so the page shows exactly what is charged.
            $svc    = \App\Models\Service::where('provider', 'pvadeals')->where('category', 'virtual_number')->first();
            $m      = 1 + ((float) ($svc->markup_percent ?? 15)) / 100;
            $all    = [];
            foreach (\App\Services\Sms\PvaDealsService::ALL_SERVICES_PLANS as $cc => $plan) {
                $all[] = ['code' => $cc, 'days' => $plan['days'], 'price_usd' => round($plan['price'] * $m, 2)];
            }
            return ApiResponse::ok(['services' => $catalog, 'all_services' => $all]);
        } catch (\Throwable $e) {
            \Log::warning('pvadeals.catalog.endpoint_error', ['error' => $e->getMessage()]);
            return ApiResponse::ok(['services' => []]);
        }
    }

    public function virtualNumberPrices(Request $request)
    {
        $request->validate([
            'provider' => ['required', 'in:5sim,smsactivate,smsman,smspool,textverified,pvadeals'],
            'service'  => ['required', 'string', 'max:40'],
        ]);

        $provider = $request->input('provider');
        $service  = $request->input('service');

        // TextVerified is US-only — return a single country entry priced via the service
        if ($provider === 'textverified') {
            try {
                $tv     = app(\App\Services\Sms\TextVerifiedService::class);
                $svc    = \App\Models\Service::where('provider', 'textverified')->where('category', 'virtual_number')->first();
                $markup = $svc ? ((float) ($svc->markup_percent ?? 20)) : 20;
                $money  = $tv->getPrice($service, 'US');
                $items  = [];
                if ($money) {
                    $baseUsd = (float) $money->toDecimal();
                    $items[] = [
                        'country_code'  => 'US',
                        'country_label' => 'United States',
                        'flag'          => '🇺🇸',
                        'count'         => 1,
                        'price_usd'     => round($baseUsd * (1 + $markup / 100), 4),
                    ];
                }
                return ApiResponse::ok(['items' => $items]);
            } catch (\Throwable $e) {
                return ApiResponse::fail('Could not load prices: ' . $e->getMessage(), null, 503);
            }
        }

        try {
            if ($provider === '5sim') {
                $raw     = app(\App\Services\Sms\FiveSimService::class)->getCountryPrices($service);
                $display = self::fiveSimDisplayMap();
            } elseif ($provider === 'smsman') {
                $raw     = app(\App\Services\Sms\SmsManService::class)->getCountryPrices($service);
                $display = self::smsManDisplayMap();
            } elseif ($provider === 'smspool') {
                $raw     = app(\App\Services\Sms\SmsPoolService::class)->getCountryPrices($service);
                $display = self::smsPoolDisplayMap();
            } elseif ($provider === 'pvadeals') {
                $raw     = app(\App\Services\Sms\PvaDealsService::class)->getCountryPrices($service);
                $display = ['US' => ['label' => 'United States', 'flag' => '🇺🇸']];
            } else {
                $raw     = app(\App\Services\Sms\SmsActivateService::class)->getCountryPrices($service);
                $display = self::smsActivateDisplayMap();
            }

            $svc     = \App\Models\Service::where('provider', $provider)->where('category', 'virtual_number')->first();
            $markup  = $svc ? ((float) ($svc->markup_percent ?? 20)) : 20;

            $items = array_map(function (array $row) use ($display, $markup) {
                $info  = $display[$row['country_code']] ?? null;
                $price = round($row['price_usd'] * (1 + $markup / 100), 4);
                return [
                    'country_code'  => $row['country_code'],
                    'country_label' => $info['label'] ?? ucwords(str_replace(['-', '_'], ' ', $row['country_code'])),
                    'flag'          => $info['flag'] ?? '🌍',
                    'count'         => $row['count'],
                    'price_usd'     => $price,
                ];
            }, $raw);

            return ApiResponse::ok(['items' => $items]);
        } catch (\Throwable $e) {
            return ApiResponse::fail('Could not load prices: ' . $e->getMessage(), null, 503);
        }
    }

    private static function fiveSimDisplayMap(): array
    {
        return [
            'russia'            => ['label' => 'Russia',             'flag' => '🇷🇺'],
            'ukraine'           => ['label' => 'Ukraine',            'flag' => '🇺🇦'],
            'kazakhstan'        => ['label' => 'Kazakhstan',         'flag' => '🇰🇿'],
            'usa'               => ['label' => 'United States',      'flag' => '🇺🇸'],
            'england'           => ['label' => 'United Kingdom',     'flag' => '🇬🇧'],
            'india'             => ['label' => 'India',              'flag' => '🇮🇳'],
            'indonesia'         => ['label' => 'Indonesia',          'flag' => '🇮🇩'],
            'china'             => ['label' => 'China',              'flag' => '🇨🇳'],
            'nigeria'           => ['label' => 'Nigeria',            'flag' => '🇳🇬'],
            'brazil'            => ['label' => 'Brazil',             'flag' => '🇧🇷'],
            'germany'           => ['label' => 'Germany',            'flag' => '🇩🇪'],
            'france'            => ['label' => 'France',             'flag' => '🇫🇷'],
            'philippines'       => ['label' => 'Philippines',        'flag' => '🇵🇭'],
            'vietnam'           => ['label' => 'Vietnam',            'flag' => '🇻🇳'],
            'malaysia'          => ['label' => 'Malaysia',           'flag' => '🇲🇾'],
            'thailand'          => ['label' => 'Thailand',           'flag' => '🇹🇭'],
            'myanmar'           => ['label' => 'Myanmar',            'flag' => '🇲🇲'],
            'kenya'             => ['label' => 'Kenya',              'flag' => '🇰🇪'],
            'tanzania'          => ['label' => 'Tanzania',           'flag' => '🇹🇿'],
            'ghana'             => ['label' => 'Ghana',              'flag' => '🇬🇭'],
            'ethiopia'          => ['label' => 'Ethiopia',           'flag' => '🇪🇹'],
            'cambodia'          => ['label' => 'Cambodia',           'flag' => '🇰🇭'],
            'canada'            => ['label' => 'Canada',             'flag' => '🇨🇦'],
            'mexico'            => ['label' => 'Mexico',             'flag' => '🇲🇽'],
            'colombia'          => ['label' => 'Colombia',           'flag' => '🇨🇴'],
            'argentina'         => ['label' => 'Argentina',          'flag' => '🇦🇷'],
            'southafrica'       => ['label' => 'South Africa',       'flag' => '🇿🇦'],
            'egypt'             => ['label' => 'Egypt',              'flag' => '🇪🇬'],
            'poland'            => ['label' => 'Poland',             'flag' => '🇵🇱'],
            'netherlands'       => ['label' => 'Netherlands',        'flag' => '🇳🇱'],
            'sweden'            => ['label' => 'Sweden',             'flag' => '🇸🇪'],
            'pakistan'          => ['label' => 'Pakistan',           'flag' => '🇵🇰'],
            'bangladesh'        => ['label' => 'Bangladesh',         'flag' => '🇧🇩'],
            'uzbekistan'        => ['label' => 'Uzbekistan',         'flag' => '🇺🇿'],
            'kyrgyzstan'        => ['label' => 'Kyrgyzstan',         'flag' => '🇰🇬'],
            'tajikistan'        => ['label' => 'Tajikistan',         'flag' => '🇹🇯'],
            'israel'            => ['label' => 'Israel',             'flag' => '🇮🇱'],
            'turkey'            => ['label' => 'Turkey',             'flag' => '🇹🇷'],
            'saudiarabia'       => ['label' => 'Saudi Arabia',       'flag' => '🇸🇦'],
            'uae'               => ['label' => 'UAE',                'flag' => '🇦🇪'],
            'iraq'              => ['label' => 'Iraq',               'flag' => '🇮🇶'],
            'iran'              => ['label' => 'Iran',               'flag' => '🇮🇷'],
            'spain'             => ['label' => 'Spain',              'flag' => '🇪🇸'],
            'italy'             => ['label' => 'Italy',              'flag' => '🇮🇹'],
            'romania'           => ['label' => 'Romania',            'flag' => '🇷🇴'],
            'belarus'           => ['label' => 'Belarus',            'flag' => '🇧🇾'],
            'moldova'           => ['label' => 'Moldova',            'flag' => '🇲🇩'],
            'azerbaijan'        => ['label' => 'Azerbaijan',         'flag' => '🇦🇿'],
            'georgia'           => ['label' => 'Georgia',            'flag' => '🇬🇪'],
            'armenia'           => ['label' => 'Armenia',            'flag' => '🇦🇲'],
            'hongkong'          => ['label' => 'Hong Kong',          'flag' => '🇭🇰'],
            'taiwan'            => ['label' => 'Taiwan',             'flag' => '🇹🇼'],
            'peru'              => ['label' => 'Peru',               'flag' => '🇵🇪'],
            'chile'             => ['label' => 'Chile',              'flag' => '🇨🇱'],
            'venezuela'         => ['label' => 'Venezuela',          'flag' => '🇻🇪'],
            'bolivia'           => ['label' => 'Bolivia',            'flag' => '🇧🇴'],
            'ecuador'           => ['label' => 'Ecuador',            'flag' => '🇪🇨'],
            'guinea'            => ['label' => 'Guinea',             'flag' => '🇬🇳'],
            'senegal'           => ['label' => 'Senegal',            'flag' => '🇸🇳'],
            'cameroon'          => ['label' => 'Cameroon',           'flag' => '🇨🇲'],
            'uganda'            => ['label' => 'Uganda',             'flag' => '🇺🇬'],
            'angola'            => ['label' => 'Angola',             'flag' => '🇦🇴'],
            'mozambique'        => ['label' => 'Mozambique',         'flag' => '🇲🇿'],
            'zambia'            => ['label' => 'Zambia',             'flag' => '🇿🇲'],
            'zimbabwe'          => ['label' => 'Zimbabwe',           'flag' => '🇿🇼'],
            'algeria'           => ['label' => 'Algeria',            'flag' => '🇩🇿'],
            'morocco'           => ['label' => 'Morocco',            'flag' => '🇲🇦'],
            'tunisia'           => ['label' => 'Tunisia',            'flag' => '🇹🇳'],
            'czech'             => ['label' => 'Czech Republic',     'flag' => '🇨🇿'],
            'portugal'          => ['label' => 'Portugal',           'flag' => '🇵🇹'],
            'austria'           => ['label' => 'Austria',            'flag' => '🇦🇹'],
            'hungary'           => ['label' => 'Hungary',            'flag' => '🇭🇺'],
            'norway'            => ['label' => 'Norway',             'flag' => '🇳🇴'],
            'denmark'           => ['label' => 'Denmark',            'flag' => '🇩🇰'],
            'finland'           => ['label' => 'Finland',            'flag' => '🇫🇮'],
            'switzerland'       => ['label' => 'Switzerland',        'flag' => '🇨🇭'],
            'bulgaria'          => ['label' => 'Bulgaria',           'flag' => '🇧🇬'],
            'croatia'           => ['label' => 'Croatia',            'flag' => '🇭🇷'],
            'lithuania'         => ['label' => 'Lithuania',          'flag' => '🇱🇹'],
            'latvia'            => ['label' => 'Latvia',             'flag' => '🇱🇻'],
            'estonia'           => ['label' => 'Estonia',            'flag' => '🇪🇪'],
            'slovakia'          => ['label' => 'Slovakia',           'flag' => '🇸🇰'],
            'mongolia'          => ['label' => 'Mongolia',           'flag' => '🇲🇳'],
            'laos'              => ['label' => 'Laos',               'flag' => '🇱🇦'],
            'srilanka'          => ['label' => 'Sri Lanka',          'flag' => '🇱🇰'],
            'nepal'             => ['label' => 'Nepal',              'flag' => '🇳🇵'],
            'cuba'              => ['label' => 'Cuba',               'flag' => '🇨🇺'],
            'dominicanrepublic' => ['label' => 'Dominican Republic', 'flag' => '🇩🇴'],
            'puertorico'        => ['label' => 'Puerto Rico',        'flag' => '🇵🇷'],
            'jamaica'           => ['label' => 'Jamaica',            'flag' => '🇯🇲'],
            'haiti'             => ['label' => 'Haiti',              'flag' => '🇭🇹'],
            'newzealand'        => ['label' => 'New Zealand',        'flag' => '🇳🇿'],
            'singapore'         => ['label' => 'Singapore',          'flag' => '🇸🇬'],
            'costarica'         => ['label' => 'Costa Rica',         'flag' => '🇨🇷'],
            'guatemala'         => ['label' => 'Guatemala',          'flag' => '🇬🇹'],
            'honduras'          => ['label' => 'Honduras',           'flag' => '🇭🇳'],
            'nicaragua'         => ['label' => 'Nicaragua',          'flag' => '🇳🇮'],
            'elsalvador'        => ['label' => 'El Salvador',        'flag' => '🇸🇻'],
            'serbia'            => ['label' => 'Serbia',             'flag' => '🇷🇸'],
            'belgium'           => ['label' => 'Belgium',            'flag' => '🇧🇪'],
            'bahrain'           => ['label' => 'Bahrain',            'flag' => '🇧🇭'],
            'kuwait'            => ['label' => 'Kuwait',             'flag' => '🇰🇼'],
            'afghanistan'       => ['label' => 'Afghanistan',        'flag' => '🇦🇫'],
            'ivorycoast'        => ['label' => 'Ivory Coast',        'flag' => '🇨🇮'],
            'mali'              => ['label' => 'Mali',               'flag' => '🇲🇱'],
            'sudan'             => ['label' => 'Sudan',              'flag' => '🇸🇩'],
            'togo'              => ['label' => 'Togo',               'flag' => '🇹🇬'],
            'jordan'            => ['label' => 'Jordan',             'flag' => '🇯🇴'],
        ];
    }

    private static function smsActivateDisplayMap(): array
    {
        return [
            '0'   => ['label' => 'Russia',             'flag' => '🇷🇺'],
            '1'   => ['label' => 'Ukraine',            'flag' => '🇺🇦'],
            '2'   => ['label' => 'Kazakhstan',         'flag' => '🇰🇿'],
            '3'   => ['label' => 'China',              'flag' => '🇨🇳'],
            '4'   => ['label' => 'Philippines',        'flag' => '🇵🇭'],
            '5'   => ['label' => 'Myanmar',            'flag' => '🇲🇲'],
            '6'   => ['label' => 'Indonesia',          'flag' => '🇮🇩'],
            '7'   => ['label' => 'Malaysia',           'flag' => '🇲🇾'],
            '8'   => ['label' => 'Kenya',              'flag' => '🇰🇪'],
            '9'   => ['label' => 'Tanzania',           'flag' => '🇹🇿'],
            '10'  => ['label' => 'Vietnam',            'flag' => '🇻🇳'],
            '11'  => ['label' => 'Kyrgyzstan',         'flag' => '🇰🇬'],
            '12'  => ['label' => 'United States',      'flag' => '🇺🇸'],
            '13'  => ['label' => 'Israel',             'flag' => '🇮🇱'],
            '14'  => ['label' => 'Hong Kong',          'flag' => '🇭🇰'],
            '15'  => ['label' => 'Poland',             'flag' => '🇵🇱'],
            '16'  => ['label' => 'United Kingdom',     'flag' => '🇬🇧'],
            '17'  => ['label' => 'Madagascar',         'flag' => '🇲🇬'],
            '18'  => ['label' => 'Congo',              'flag' => '🇨🇬'],
            '19'  => ['label' => 'Nigeria',            'flag' => '🇳🇬'],
            '20'  => ['label' => 'Macau',              'flag' => '🇲🇴'],
            '21'  => ['label' => 'Egypt',              'flag' => '🇪🇬'],
            '22'  => ['label' => 'India',              'flag' => '🇮🇳'],
            '23'  => ['label' => 'Ireland',            'flag' => '🇮🇪'],
            '24'  => ['label' => 'Cambodia',           'flag' => '🇰🇭'],
            '25'  => ['label' => 'Laos',               'flag' => '🇱🇦'],
            '26'  => ['label' => 'Haiti',              'flag' => '🇭🇹'],
            '27'  => ['label' => 'Ivory Coast',        'flag' => '🇨🇮'],
            '28'  => ['label' => 'Gambia',             'flag' => '🇬🇲'],
            '29'  => ['label' => 'Serbia',             'flag' => '🇷🇸'],
            '30'  => ['label' => 'Yemen',              'flag' => '🇾🇪'],
            '31'  => ['label' => 'South Africa',       'flag' => '🇿🇦'],
            '32'  => ['label' => 'Romania',            'flag' => '🇷🇴'],
            '33'  => ['label' => 'Colombia',           'flag' => '🇨🇴'],
            '34'  => ['label' => 'Estonia',            'flag' => '🇪🇪'],
            '35'  => ['label' => 'Azerbaijan',         'flag' => '🇦🇿'],
            '36'  => ['label' => 'Canada',             'flag' => '🇨🇦'],
            '37'  => ['label' => 'Morocco',            'flag' => '🇲🇦'],
            '38'  => ['label' => 'Ghana',              'flag' => '🇬🇭'],
            '39'  => ['label' => 'Argentina',          'flag' => '🇦🇷'],
            '40'  => ['label' => 'Uzbekistan',         'flag' => '🇺🇿'],
            '41'  => ['label' => 'Cameroon',           'flag' => '🇨🇲'],
            '42'  => ['label' => 'Chad',               'flag' => '🇹🇩'],
            '43'  => ['label' => 'Germany',            'flag' => '🇩🇪'],
            '44'  => ['label' => 'Lithuania',          'flag' => '🇱🇹'],
            '45'  => ['label' => 'Croatia',            'flag' => '🇭🇷'],
            '46'  => ['label' => 'Sweden',             'flag' => '🇸🇪'],
            '47'  => ['label' => 'Iraq',               'flag' => '🇮🇶'],
            '48'  => ['label' => 'Netherlands',        'flag' => '🇳🇱'],
            '49'  => ['label' => 'Latvia',             'flag' => '🇱🇻'],
            '50'  => ['label' => 'Austria',            'flag' => '🇦🇹'],
            '51'  => ['label' => 'Belarus',            'flag' => '🇧🇾'],
            '52'  => ['label' => 'Thailand',           'flag' => '🇹🇭'],
            '53'  => ['label' => 'Saudi Arabia',       'flag' => '🇸🇦'],
            '54'  => ['label' => 'Mexico',             'flag' => '🇲🇽'],
            '55'  => ['label' => 'Taiwan',             'flag' => '🇹🇼'],
            '56'  => ['label' => 'Spain',              'flag' => '🇪🇸'],
            '57'  => ['label' => 'Iran',               'flag' => '🇮🇷'],
            '58'  => ['label' => 'Algeria',            'flag' => '🇩🇿'],
            '59'  => ['label' => 'Slovenia',           'flag' => '🇸🇮'],
            '60'  => ['label' => 'Bangladesh',         'flag' => '🇧🇩'],
            '61'  => ['label' => 'Senegal',            'flag' => '🇸🇳'],
            '62'  => ['label' => 'Turkey',             'flag' => '🇹🇷'],
            '63'  => ['label' => 'Czech Republic',     'flag' => '🇨🇿'],
            '64'  => ['label' => 'Sri Lanka',          'flag' => '🇱🇰'],
            '65'  => ['label' => 'Peru',               'flag' => '🇵🇪'],
            '66'  => ['label' => 'Pakistan',           'flag' => '🇵🇰'],
            '67'  => ['label' => 'New Zealand',        'flag' => '🇳🇿'],
            '68'  => ['label' => 'Guinea',             'flag' => '🇬🇳'],
            '69'  => ['label' => 'Mali',               'flag' => '🇲🇱'],
            '70'  => ['label' => 'Venezuela',          'flag' => '🇻🇪'],
            '71'  => ['label' => 'Ethiopia',           'flag' => '🇪🇹'],
            '72'  => ['label' => 'Mongolia',           'flag' => '🇲🇳'],
            '73'  => ['label' => 'Brazil',             'flag' => '🇧🇷'],
            '74'  => ['label' => 'Afghanistan',        'flag' => '🇦🇫'],
            '75'  => ['label' => 'Uganda',             'flag' => '🇺🇬'],
            '76'  => ['label' => 'Angola',             'flag' => '🇦🇴'],
            '77'  => ['label' => 'Cyprus',             'flag' => '🇨🇾'],
            '78'  => ['label' => 'France',             'flag' => '🇫🇷'],
            '79'  => ['label' => 'Papua New Guinea',   'flag' => '🇵🇬'],
            '80'  => ['label' => 'Mozambique',         'flag' => '🇲🇿'],
            '81'  => ['label' => 'Nepal',              'flag' => '🇳🇵'],
            '82'  => ['label' => 'Belgium',            'flag' => '🇧🇪'],
            '83'  => ['label' => 'Bulgaria',           'flag' => '🇧🇬'],
            '84'  => ['label' => 'Hungary',            'flag' => '🇭🇺'],
            '85'  => ['label' => 'Moldova',            'flag' => '🇲🇩'],
            '86'  => ['label' => 'Italy',              'flag' => '🇮🇹'],
            '87'  => ['label' => 'Paraguay',           'flag' => '🇵🇾'],
            '88'  => ['label' => 'Honduras',           'flag' => '🇭🇳'],
            '89'  => ['label' => 'Tunisia',            'flag' => '🇹🇳'],
            '90'  => ['label' => 'Nicaragua',          'flag' => '🇳🇮'],
            '91'  => ['label' => 'Timor-Leste',        'flag' => '🇹🇱'],
            '92'  => ['label' => 'Bolivia',            'flag' => '🇧🇴'],
            '93'  => ['label' => 'Costa Rica',         'flag' => '🇨🇷'],
            '94'  => ['label' => 'Guatemala',          'flag' => '🇬🇹'],
            '95'  => ['label' => 'UAE',                'flag' => '🇦🇪'],
            '96'  => ['label' => 'Zimbabwe',           'flag' => '🇿🇼'],
            '97'  => ['label' => 'Puerto Rico',        'flag' => '🇵🇷'],
            '98'  => ['label' => 'Sudan',              'flag' => '🇸🇩'],
            '99'  => ['label' => 'Togo',               'flag' => '🇹🇬'],
            '100' => ['label' => 'Kuwait',             'flag' => '🇰🇼'],
            '101' => ['label' => 'El Salvador',        'flag' => '🇸🇻'],
            '102' => ['label' => 'Libya',              'flag' => '🇱🇾'],
            '103' => ['label' => 'Jamaica',            'flag' => '🇯🇲'],
            '104' => ['label' => 'Trinidad & Tobago',  'flag' => '🇹🇹'],
            '105' => ['label' => 'Ecuador',            'flag' => '🇪🇨'],
            '106' => ['label' => 'Malawi',             'flag' => '🇲🇼'],
            '107' => ['label' => 'Zambia',             'flag' => '🇿🇲'],
            '108' => ['label' => 'Georgia',            'flag' => '🇬🇪'],
            '109' => ['label' => 'Bahrain',            'flag' => '🇧🇭'],
            '110' => ['label' => 'Botswana',           'flag' => '🇧🇼'],
            '111' => ['label' => 'Armenia',            'flag' => '🇦🇲'],
            '112' => ['label' => 'Cuba',               'flag' => '🇨🇺'],
            '113' => ['label' => 'Dominican Rep.',     'flag' => '🇩🇴'],
            '114' => ['label' => 'Chile',              'flag' => '🇨🇱'],
            '115' => ['label' => 'Norway',             'flag' => '🇳🇴'],
            '116' => ['label' => 'Finland',            'flag' => '🇫🇮'],
            '117' => ['label' => 'Denmark',            'flag' => '🇩🇰'],
            '118' => ['label' => 'Switzerland',        'flag' => '🇨🇭'],
            '119' => ['label' => 'Portugal',           'flag' => '🇵🇹'],
            '120' => ['label' => 'Slovakia',           'flag' => '🇸🇰'],
            '121' => ['label' => 'Tajikistan',         'flag' => '🇹🇯'],
        ];
    }

    // SMS-Man country IDs — verify against your SMS-Man dashboard if counts differ
    private static function smsManDisplayMap(): array
    {
        return [
            '1'  => ['label' => 'Russia',             'flag' => '🇷🇺'],
            '2'  => ['label' => 'Ukraine',            'flag' => '🇺🇦'],
            '3'  => ['label' => 'Kazakhstan',         'flag' => '🇰🇿'],
            '4'  => ['label' => 'China',              'flag' => '🇨🇳'],
            '5'  => ['label' => 'Philippines',        'flag' => '🇵🇭'],
            '6'  => ['label' => 'Myanmar',            'flag' => '🇲🇲'],
            '7'  => ['label' => 'Indonesia',          'flag' => '🇮🇩'],
            '8'  => ['label' => 'Malaysia',           'flag' => '🇲🇾'],
            '9'  => ['label' => 'Kenya',              'flag' => '🇰🇪'],
            '10' => ['label' => 'Tanzania',           'flag' => '🇹🇿'],
            '11' => ['label' => 'Vietnam',            'flag' => '🇻🇳'],
            '12' => ['label' => 'Kyrgyzstan',         'flag' => '🇰🇬'],
            '13' => ['label' => 'United States',      'flag' => '🇺🇸'],
            '14' => ['label' => 'United Kingdom',     'flag' => '🇬🇧'],
            '15' => ['label' => 'Thailand',           'flag' => '🇹🇭'],
            '16' => ['label' => 'Saudi Arabia',       'flag' => '🇸🇦'],
            '17' => ['label' => 'Mexico',             'flag' => '🇲🇽'],
            '18' => ['label' => 'Nigeria',            'flag' => '🇳🇬'],
            '19' => ['label' => 'Egypt',              'flag' => '🇪🇬'],
            '20' => ['label' => 'Bangladesh',         'flag' => '🇧🇩'],
            '21' => ['label' => 'Ghana',              'flag' => '🇬🇭'],
            '22' => ['label' => 'Colombia',           'flag' => '🇨🇴'],
            '23' => ['label' => 'Brazil',             'flag' => '🇧🇷'],
            '24' => ['label' => 'Argentina',          'flag' => '🇦🇷'],
            '25' => ['label' => 'India',              'flag' => '🇮🇳'],
            '26' => ['label' => 'Pakistan',           'flag' => '🇵🇰'],
            '27' => ['label' => 'Cambodia',           'flag' => '🇰🇭'],
            '28' => ['label' => 'Ethiopia',           'flag' => '🇪🇹'],
            '29' => ['label' => 'Israel',             'flag' => '🇮🇱'],
            '30' => ['label' => 'Iran',               'flag' => '🇮🇷'],
            '31' => ['label' => 'UAE',                'flag' => '🇦🇪'],
            '32' => ['label' => 'Turkey',             'flag' => '🇹🇷'],
            '33' => ['label' => 'Germany',            'flag' => '🇩🇪'],
            '34' => ['label' => 'France',             'flag' => '🇫🇷'],
            '35' => ['label' => 'Sweden',             'flag' => '🇸🇪'],
            '36' => ['label' => 'Netherlands',        'flag' => '🇳🇱'],
            '37' => ['label' => 'Poland',             'flag' => '🇵🇱'],
            '38' => ['label' => 'Romania',            'flag' => '🇷🇴'],
            '39' => ['label' => 'Belarus',            'flag' => '🇧🇾'],
            '40' => ['label' => 'Moldova',            'flag' => '🇲🇩'],
            '41' => ['label' => 'Azerbaijan',         'flag' => '🇦🇿'],
            '42' => ['label' => 'Uzbekistan',         'flag' => '🇺🇿'],
            '43' => ['label' => 'Tajikistan',         'flag' => '🇹🇯'],
            '44' => ['label' => 'Canada',             'flag' => '🇨🇦'],
            '45' => ['label' => 'South Africa',       'flag' => '🇿🇦'],
            '46' => ['label' => 'Iraq',               'flag' => '🇮🇶'],
            '47' => ['label' => 'Spain',              'flag' => '🇪🇸'],
            '48' => ['label' => 'Italy',              'flag' => '🇮🇹'],
            '49' => ['label' => 'Portugal',           'flag' => '🇵🇹'],
            '50' => ['label' => 'Morocco',            'flag' => '🇲🇦'],
            '51' => ['label' => 'Hong Kong',          'flag' => '🇭🇰'],
            '52' => ['label' => 'Sri Lanka',          'flag' => '🇱🇰'],
            '53' => ['label' => 'Georgia',            'flag' => '🇬🇪'],
            '54' => ['label' => 'Armenia',            'flag' => '🇦🇲'],
            '55' => ['label' => 'Mongolia',           'flag' => '🇲🇳'],
            '56' => ['label' => 'Nepal',              'flag' => '🇳🇵'],
            '57' => ['label' => 'Venezuela',          'flag' => '🇻🇪'],
            '58' => ['label' => 'Peru',               'flag' => '🇵🇪'],
            '59' => ['label' => 'Chile',              'flag' => '🇨🇱'],
            '60' => ['label' => 'Ecuador',            'flag' => '🇪🇨'],
        ];
    }

    private static function smsPoolDisplayMap(): array
    {
        // Keys must match ISO codes returned by SmsPoolService::$countryMap
        return [
            'US' => ['label' => 'United States',  'flag' => '🇺🇸'],
            'GB' => ['label' => 'United Kingdom',  'flag' => '🇬🇧'],
            'UK' => ['label' => 'United Kingdom',  'flag' => '🇬🇧'],
            'RU' => ['label' => 'Russia',          'flag' => '🇷🇺'],
            'NG' => ['label' => 'Nigeria',         'flag' => '🇳🇬'],
            'IN' => ['label' => 'India',           'flag' => '🇮🇳'],
            'ID' => ['label' => 'Indonesia',       'flag' => '🇮🇩'],
            'PH' => ['label' => 'Philippines',     'flag' => '🇵🇭'],
            'BR' => ['label' => 'Brazil',          'flag' => '🇧🇷'],
            'MX' => ['label' => 'Mexico',          'flag' => '🇲🇽'],
            'UA' => ['label' => 'Ukraine',         'flag' => '🇺🇦'],
            'PK' => ['label' => 'Pakistan',        'flag' => '🇵🇰'],
            'KH' => ['label' => 'Cambodia',        'flag' => '🇰🇭'],
            'VN' => ['label' => 'Vietnam',         'flag' => '🇻🇳'],
            'CN' => ['label' => 'China',           'flag' => '🇨🇳'],
            'KE' => ['label' => 'Kenya',           'flag' => '🇰🇪'],
            'GH' => ['label' => 'Ghana',           'flag' => '🇬🇭'],
            'ZA' => ['label' => 'South Africa',    'flag' => '🇿🇦'],
            'CA' => ['label' => 'Canada',          'flag' => '🇨🇦'],
            'AU' => ['label' => 'Australia',       'flag' => '🇦🇺'],
            'DE' => ['label' => 'Germany',         'flag' => '🇩🇪'],
            'FR' => ['label' => 'France',          'flag' => '🇫🇷'],
            'IT' => ['label' => 'Italy',           'flag' => '🇮🇹'],
            'ES' => ['label' => 'Spain',           'flag' => '🇪🇸'],
            'PL' => ['label' => 'Poland',          'flag' => '🇵🇱'],
            'NL' => ['label' => 'Netherlands',     'flag' => '🇳🇱'],
            'SE' => ['label' => 'Sweden',          'flag' => '🇸🇪'],
            'TR' => ['label' => 'Turkey',          'flag' => '🇹🇷'],
            'TH' => ['label' => 'Thailand',        'flag' => '🇹🇭'],
            'MY' => ['label' => 'Malaysia',        'flag' => '🇲🇾'],
            'SG' => ['label' => 'Singapore',       'flag' => '🇸🇬'],
            'EG' => ['label' => 'Egypt',           'flag' => '🇪🇬'],
            'ET' => ['label' => 'Ethiopia',        'flag' => '🇪🇹'],
            'CO' => ['label' => 'Colombia',        'flag' => '🇨🇴'],
            'IL' => ['label' => 'Israel',          'flag' => '🇮🇱'],
            'SA' => ['label' => 'Saudi Arabia',    'flag' => '🇸🇦'],
            'AE' => ['label' => 'UAE',             'flag' => '🇦🇪'],
            'BD' => ['label' => 'Bangladesh',      'flag' => '🇧🇩'],
            'KZ' => ['label' => 'Kazakhstan',      'flag' => '🇰🇿'],
            'MM' => ['label' => 'Myanmar',         'flag' => '🇲🇲'],
            'HK' => ['label' => 'Hong Kong',       'flag' => '🇭🇰'],
        ];
    }

    public function orders(Request $request)
    {
        $request->validate(['per_page' => ['nullable', 'integer', 'min:1', 'max:100']]);

        $page = ServiceOrder::with('service')
            ->where('user_id', $request->user()->id)
            ->orderByDesc('id')
            ->paginate((int) ($request->input('per_page') ?? 20));

        return ApiResponse::ok([
            'items' => ServiceOrderResource::collection($page->items()),
            'meta'  => [
                'current_page' => $page->currentPage(),
                'last_page'    => $page->lastPage(),
                'per_page'     => $page->perPage(),
                'total'        => $page->total(),
            ],
        ]);
    }

    public function order(Request $request, string $publicId)
    {
        $order = ServiceOrder::with('service')
            ->where('public_id', $publicId)
            ->where('user_id', $request->user()->id)
            ->firstOrFail();
        return ApiResponse::ok(new ServiceOrderResource($order));
    }

    /**
     * Email a bill receipt (with the electricity token) again: to the account
     * email, or to another address the customer types.
     */
    public function emailReceipt(Request $request, string $publicId)
    {
        $request->validate(['email' => ['nullable', 'email:rfc', 'max:150']]);

        $order = ServiceOrder::with(['service', 'user'])
            ->where('public_id', $publicId)
            ->where('user_id', $request->user()->id)
            ->firstOrFail();

        if ($order->service?->category !== 'utility' || $order->status !== 'completed') {
            return ApiResponse::fail('A receipt can only be emailed for a completed bill payment.', null, 422);
        }

        $other = $request->input('email');
        $sent  = app(\App\Services\ServicePurchaseService::class)
            ->sendBillReceipt($order, $other, includeAccountEmail: ! $other);

        if (! $sent) {
            return ApiResponse::fail('We could not send the email right now. Please try again shortly.', null, 503);
        }
        \App\Support\Audit::log('service.bill_receipt_emailed', $order);

        return ApiResponse::ok(['sent_to' => $sent], 'Receipt sent to ' . implode(', ', $sent) . '.');
    }

    public function dataPlans(Request $request)
    {
        $request->validate(['network' => ['required', 'in:MTN,Airtel,Glo,9mobile']]);
        $plans = app(\App\Services\FlutterwaveBillsService::class)
            ->getDataPlans($request->input('network'));
        return ApiResponse::ok($plans);
    }

    public function validateMeter(Request $request)
    {
        $request->validate([
            'meter_number' => ['required', 'string'],
            'disco'        => ['required', 'string'],
            'meter_type'   => ['nullable', 'in:prepaid,postpaid'],
        ]);

        try {
            $result = app(\App\Services\FlutterwaveBillsService::class)->validateMeter(
                meterNumber: $request->input('meter_number'),
                disco:       $request->input('disco'),
                meterType:   $request->input('meter_type', 'prepaid'),
            );
            return ApiResponse::ok([
                'customer_name'   => $result['name'] ?? $result['customer_name'] ?? null,
                'customer_number' => $result['address'] ?? $result['meter_number'] ?? $request->input('meter_number'),
                'meter_type'      => $request->input('meter_type', 'prepaid'),
            ]);
        } catch (\Throwable $e) {
            report($e);
            return ApiResponse::fail('We could not find that meter. Check the number, the company and the meter type.', null, 422);
        }
    }

    public function tvPlans(Request $request)
    {
        $request->validate(['provider' => ['required', 'string', 'in:DSTV,GOtv,Showmax,StarTimes']]);
        $plans = app(\App\Services\FlutterwaveBillsService::class)
            ->getTVPlans($request->input('provider'));
        return ApiResponse::ok($plans);
    }

    public function validateSmartcard(Request $request)
    {
        $request->validate([
            'smartcard_number' => ['required', 'string'],
            'item_code'        => ['required', 'string'],
            'biller_code'      => ['nullable', 'string'],
        ]);

        try {
            $result = app(\App\Services\FlutterwaveBillsService::class)->validateSmartcard(
                smartcardNumber: $request->input('smartcard_number'),
                itemCode:        $request->input('item_code'),
                billerCode:      $request->input('biller_code'),
            );
            return ApiResponse::ok([
                'customer_name'    => $result['name'] ?? $result['customer_name'] ?? null,
                'smartcard_number' => $request->input('smartcard_number'),
            ]);
        } catch (\Throwable $e) {
            report($e);
            return ApiResponse::fail('We could not find that smartcard. Check the number and the plan.', null, 422);
        }
    }

    public function cancel(Request $request, string $publicId)
    {
        $order = ServiceOrder::where('public_id', $publicId)
            ->where('user_id', $request->user()->id)
            ->firstOrFail();

        if ($order->status === 'refunded') {
            return ApiResponse::fail('Already refunded.', null, 422);
        }
        if (! in_array($order->status, ['completed', 'provisioning', 'pending'])) {
            return ApiResponse::fail('This order cannot be cancelled.', null, 422);
        }
        // Only phone-number orders can be cancelled. Airtime, bills, gift cards,
        // eSIMs and SMM orders are delivered instantly and cannot be reversed.
        $order->loadMissing('service');
        $cancellableProviders = ['5sim', 'smsactivate', 'smsman', 'smspool', 'pvadeals', 'textverified', 'textverified_rental'];
        if (! in_array($order->service->provider ?? '', $cancellableProviders, true)) {
            return ApiResponse::fail('This order was delivered instantly and cannot be cancelled. Contact support if something went wrong.', null, 422);
        }
        if (! empty($order->delivery['sms_code'] ?? null) || ! empty($order->delivery['had_code'] ?? null)) {
            return ApiResponse::fail('A code was already received for this number. Refunds are not available after a code has been delivered.', null, 422);
        }

        // LTR pvadeals numbers: only cancellable when PvaDeals flagged allowFlag=true on purchase
        if (
            ($order->delivery['number_type'] ?? '') === 'LTR' &&
            ($order->service->provider ?? '') === 'pvadeals' &&
            ! ($order->delivery['allow_flag'] ?? false)
        ) {
            return ApiResponse::fail('This LTR number cannot be cancelled early. It is active until ' . ($order->delivery['expires_at'] ?? 'expiry') . '.', null, 422);
        }

        $holdTx = $order->transaction;
        if (! $holdTx) {
            return ApiResponse::fail('No transaction found for this order.', null, 422);
        }

        // Cancel with the provider first. Only refund once the provider confirms,
        // otherwise we would refund a number the provider still charges us for.
        if ($order->provider_order_id) {
            $provider  = $order->service->provider ?? '';
            $confirmed = false;
            try {
                $confirmed = match ($provider) {
                    '5sim'                => app(\App\Services\Sms\FiveSimService::class)->cancel($order->provider_order_id),
                    'smsactivate'         => app(\App\Services\Sms\SmsActivateService::class)->cancel($order->provider_order_id),
                    'smsman'              => app(\App\Services\Sms\SmsManService::class)->cancel($order->provider_order_id),
                    'smspool'             => app(\App\Services\Sms\SmsPoolService::class)->cancel($order->provider_order_id),
                    'pvadeals'            => app(\App\Services\Sms\PvaDealsService::class)->cancel($order->provider_order_id),
                    'textverified'        => app(\App\Services\Sms\TextVerifiedService::class)->cancel($order->provider_order_id),
                    'textverified_rental' => app(\App\Services\Sms\TextVerifiedService::class)->cancelRental($order->provider_order_id),
                    default               => false,
                };
            } catch (\Throwable $e) {
                \Log::warning('cancel.provider_cancel_failed', ['order' => $publicId, 'error' => $e->getMessage()]);
            }
            if (! $confirmed) {
                \Log::warning('cancel.provider_refused', ['order' => $publicId, 'provider' => $provider]);
                $isRental = $provider === 'textverified_rental' || (($order->delivery['number_type'] ?? '') === 'LTR');
                return ApiResponse::fail($isRental
                    ? 'The provider would not release this rental number, so it cannot be refunded right now. Please contact support.'
                    : 'This number can\'t be cancelled early. If no code arrives, your wallet is refunded automatically a couple of minutes after the timer runs out.', null, 409);
            }
        }

        // Refund the wallet — handle both PROCESSING (hold) and SUCCESS (settled) states
        $wallets = app(\App\Services\Wallet\WalletService::class);
        $refunded = \Illuminate\Support\Facades\DB::transaction(function () use ($wallets, $holdTx, $order) {
            // Lock the order: a second click, or the automatic refund job, must not refund again.
            $locked = ServiceOrder::whereKey($order->id)->lockForUpdate()->first();
            if (! $locked || $locked->refunded_at || $locked->status === 'refunded') {
                return false;
            }
            $freshTx   = $holdTx->fresh();
            $txStatus  = $freshTx->status;
            // Normalise to string whether it's an enum or a plain string
            $statusStr = $txStatus instanceof \BackedEnum ? $txStatus->value : (string) $txStatus;

            if ($statusStr === 'processing') {
                // Transaction still in suspense — use normal refund path
                $wallets->refundSuspense(
                    $freshTx,
                    'cancel_refund:' . $order->public_id,
                    'Number cancelled by user',
                );
            } else {
                // Transaction already settled — credit wallet directly
                $wallet = $freshTx->wallet;
                $amount = \App\Support\Money::minor($freshTx->amount_minor, $freshTx->currency);
                $wallets->fundFromPayment(
                    wallet: $wallet,
                    amount: $amount,
                    cashAccountCode: \App\Services\Ledger\ChartOfAccounts::SUSPENSE,
                    idempotencyKey: 'cancel_refund:' . $order->public_id,
                    description: 'Refund: number cancelled by user',
                );
            }

            $order->update([
                'status'         => 'refunded',
                'failure_reason' => 'Cancelled by user',
                'refunded_at'    => now(),
            ]);
            return true;
        });

        if (! $refunded) {
            return ApiResponse::fail('Already refunded.', null, 422);
        }

        \App\Support\Audit::log('service.cancelled', $order);

        return ApiResponse::ok(
            new \App\Http\Resources\ServiceOrderResource($order->fresh()->loadMissing('service')),
            'Order cancelled and wallet refunded.'
        );
    }

    /**
     * Poll the SMM panel for order status + notes (account credentials).
     * POST /orders/{id}/smm-status
     */
    public function smmOrderStatus(Request $request, string $publicId)
    {
        $order = ServiceOrder::where('public_id', $publicId)
            ->where('user_id', $request->user()->id)
            ->firstOrFail();

        if (! in_array($order->service->provider ?? '', ['smmpanel'])) {
            return ApiResponse::fail('Not an SMM order.', null, 422);
        }

        if (! $order->provider_order_id) {
            return ApiResponse::fail('No panel order ID on record.', null, 422);
        }

        try {
            $panel  = \App\Services\Smm\SmmPanelService::forCategory($order->service->category ?? 'smm');
            $result = $panel->getOrderStatus($order->provider_order_id);
        } catch (\Throwable $e) {
            return ApiResponse::fail('Could not reach SMM panel: ' . $e->getMessage(), null, 503);
        }

        $status  = $result['status']  ?? 'Unknown';
        $notes   = trim((string) ($result['notes'] ?? $result['note'] ?? ''));
        $remains = (int) ($result['remains'] ?? 0);

        $delivery = array_merge((array) $order->delivery, [
            'smm_status' => $status,
            'remains'    => $remains,
        ]);

        if ($notes !== '') {
            $delivery['notes'] = $notes;
        }

        $order->update(['delivery' => $delivery]);

        if (in_array(strtolower($status), ['completed', 'partial'])) {
            \App\Support\Audit::log('service.smm_completed', $order, ['status' => $status]);
        }

        return ApiResponse::ok([
            'status'   => $status,
            'remains'  => $remains,
            'notes'    => $notes ?: null,
            'delivery' => $order->fresh()->delivery,
        ], $status);
    }

    public function fetchCode(Request $request, string $publicId)
    {
        $order = ServiceOrder::where('public_id', $publicId)
            ->where('user_id', $request->user()->id)
            ->firstOrFail();

        if ($order->status !== 'completed') {
            return ApiResponse::fail('Order is not active.', null, 422);
        }

        if (! $order->provider_order_id) {
            return ApiResponse::fail('No provider order ID.', null, 422);
        }

        $code = null;
        try {
            $provider = $order->service->provider;
            if ($provider === '5sim') {
                $code = app(\App\Services\Sms\FiveSimService::class)->fetchCode($order->provider_order_id);
            } elseif ($provider === 'smsman') {
                $code = app(\App\Services\Sms\SmsManService::class)->fetchCode($order->provider_order_id);
            } elseif ($provider === 'smsactivate') {
                $code = app(\App\Services\Sms\SmsActivateService::class)->fetchCode($order->provider_order_id);
            } elseif ($provider === 'smspool') {
                $code = app(\App\Services\Sms\SmsPoolService::class)->fetchCode($order->provider_order_id);
            } elseif ($provider === 'pvadeals') {
                $code = app(\App\Services\Sms\PvaDealsService::class)->fetchCode($order->provider_order_id);
            } elseif ($provider === 'textverified') {
                $code = app(\App\Services\Sms\TextVerifiedService::class)->fetchCode($order->provider_order_id);
            } elseif ($provider === 'textverified_rental') {
                $code = app(\App\Services\Sms\TextVerifiedService::class)->fetchRentalSms($order->provider_order_id);
            }
        } catch (\Throwable $e) {
            \Log::warning('order.fetch_code_failed', ['order' => $publicId, 'error' => $e->getMessage()]);
            return ApiResponse::fail('Could not reach the number provider. Trying again shortly.', null, 503);
        }

        if ($code) {
            $delivery = array_merge((array) $order->delivery, ['sms_code' => $code]);
            $order->update(['delivery' => $delivery]);
            \App\Support\Audit::log('service.code_received', $order);
        }

        return ApiResponse::ok([
            'code'     => $code,
            'delivery' => $order->fresh()->delivery,
        ], $code ? 'Code received!' : 'No code yet.');
    }
}

<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ServiceResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'code'        => $this->code,
            'name'        => $this->name,
            'category'    => $this->category,
            'provider'    => $this->provider,
            'description' => $this->description,
            'is_active'   => (bool) $this->is_active,
            'currency'    => $this->currency,
            // For naira bills: how many naira one wallet dollar buys,
            // so the app can show the exact dollar charge before purchase.
            'ngn_per_usd' => $this->when($this->category === 'utility', function () {
                // Bills are charged at face value (see ServicePurchaseService::purchaseUtilityBill).
                return round(max(1.0, (float) config('services.platform.ngn_usd_rate', 1600)), 4);
            }),
            // Flat naira fee added on top of the bill (electricity only).
            'fee_ngn' => $this->when($this->category === 'utility', fn () =>
                $this->code === 'utility_electricity' ? \App\Services\ServicePurchaseService::ELECTRICITY_FEE_NGN : 0),
        ];
    }
}

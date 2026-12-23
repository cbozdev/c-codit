<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Beneficiary;
use App\Support\ApiResponse;
use Illuminate\Http\Request;

class BeneficiaryController extends Controller
{
    /** GET /beneficiaries?kind=electricity */
    public function index(Request $request)
    {
        $request->validate(['kind' => ['nullable', 'string', 'in:airtime,data,electricity,tv']]);
        if (! Beneficiary::tableReady()) return ApiResponse::ok([]);

        $items = Beneficiary::where('user_id', $request->user()->id)
            ->when($request->input('kind'), fn ($q, $k) => $q->where('kind', $k))
            ->orderByDesc('last_used_at')
            ->limit(Beneficiary::MAX_PER_USER)
            ->get()
            ->map(fn (Beneficiary $b) => [
                'id'           => $b->id,
                'kind'         => $b->kind,
                'value'        => $b->value,
                'label'        => $b->label,
                'network'      => $b->meta['network'] ?? null,
                'meter_type'   => $b->meta['meter_type'] ?? null,
                'service_code' => $b->meta['service_code'] ?? null,
                'last_used_at' => $b->last_used_at?->toIso8601String(),
            ]);

        return ApiResponse::ok($items);
    }

    /** DELETE /beneficiaries/{id} */
    public function destroy(Request $request, int $id)
    {
        if (! Beneficiary::tableReady()) return ApiResponse::ok(null, 'Removed.');
        Beneficiary::where('user_id', $request->user()->id)->where('id', $id)->delete();
        return ApiResponse::ok(null, 'Removed.');
    }
}

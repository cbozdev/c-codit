<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Service;
use App\Support\ApiResponse;
use Illuminate\Support\Facades\Cache;

/**
 * Public, read-only list of the service categories that are switched on.
 * The marketing site uses it so "Coming soon" labels update by themselves
 * when an admin enables a service. Cached for 60 seconds.
 */
class PublicStatusController extends Controller
{
    public function __invoke()
    {
        $categories = Cache::remember('public.service-status', 60, function () {
            return Service::where('is_active', true)
                ->distinct()
                ->pluck('category')
                ->values()
                ->all();
        });

        return ApiResponse::ok(['live_categories' => $categories]);
    }
}

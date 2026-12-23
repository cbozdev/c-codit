<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

/** A phone, meter or smartcard number a customer pays bills for and wants to reuse. */
class Beneficiary extends Model
{
    public const MAX_PER_USER = 30;

    /** Bill service code → beneficiary kind and the request field that holds the number. */
    public const KINDS = [
        'utility_airtime_ng'  => ['airtime', 'phone_number'],
        'utility_data_ng'     => ['data', 'phone_number'],
        'utility_electricity' => ['electricity', 'meter_number'],
        'utility_dstv'        => ['tv', 'smartcard_number'],
        'utility_startimes'   => ['tv', 'smartcard_number'],
    ];

    protected $fillable = ['user_id', 'kind', 'value', 'label', 'meta', 'last_used_at'];

    protected $casts = ['meta' => 'array', 'last_used_at' => 'datetime'];

    public static function tableReady(): bool
    {
        try {
            return Schema::hasTable('beneficiaries');
        } catch (\Throwable) {
            return false;
        }
    }

    /**
     * Save (or refresh) the number used on a successful bill order. Never throws:
     * a failure here must not affect a purchase that has already gone through.
     */
    public static function rememberFromOrder(User $user, ServiceOrder $order, string $serviceCode, ?string $label = null): void
    {
        try {
            if (! isset(self::KINDS[$serviceCode]) || ! self::tableReady()) return;
            $status = $order->status instanceof \BackedEnum ? $order->status->value : (string) $order->status;
            if (in_array($status, ['failed', 'refunded', 'cancelled'], true)) return;

            [$kind, $field] = self::KINDS[$serviceCode];
            $req   = (array) $order->request;
            $value = preg_replace('/\s+/', '', (string) ($req[$field] ?? ''));
            if ($value === '' || strlen($value) > 40) return;

            $meta = array_filter([
                'service_code' => $serviceCode,
                'network'      => $req['network'] ?? null,
                'meter_type'   => $req['meter_type'] ?? null,
            ]);
            // The account name the biller returned when the customer verified the number.
            $name = $label !== null ? trim(strip_tags($label)) : null;
            $name = $name === '' ? null : $name;

            $existing = self::where('user_id', $user->id)->where('kind', $kind)->where('value', $value)->first();
            if ($existing) {
                $existing->update([
                    'meta'         => array_merge((array) $existing->meta, $meta),
                    'label'        => $existing->label ?: (is_string($name) ? mb_substr($name, 0, 80) : null),
                    'last_used_at' => now(),
                ]);
                return;
            }
            if (self::where('user_id', $user->id)->count() >= self::MAX_PER_USER) {
                // Make room by dropping the one used longest ago.
                self::where('user_id', $user->id)->orderBy('last_used_at')->first()?->delete();
            }
            self::create([
                'user_id'      => $user->id,
                'kind'         => $kind,
                'value'        => $value,
                'label'        => is_string($name) ? mb_substr($name, 0, 80) : null,
                'meta'         => $meta,
                'last_used_at' => now(),
            ]);
        } catch (\Throwable $e) {
            Log::warning('beneficiary.save_failed', ['order' => $order->public_id ?? null, 'error' => $e->getMessage()]);
        }
    }
}

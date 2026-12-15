<?php

namespace App\Services;

use RuntimeException;

/**
 * Flutterwave did not answer clearly, so we cannot tell whether the bill was paid.
 * The order must stay on hold (never refunded straight away) until the
 * bills:reconcile job finds out from Flutterwave.
 */
class BillPaymentUnconfirmedException extends RuntimeException
{
}

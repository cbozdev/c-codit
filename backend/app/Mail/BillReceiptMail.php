<?php

namespace App\Mail;

use App\Models\ServiceOrder;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

/**
 * Receipt for a bill payment (electricity, airtime, data, TV).
 * For prepaid electricity it carries the meter token, so the customer
 * still has it if they close the page.
 */
class BillReceiptMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(public readonly ServiceOrder $order) {}

    public function envelope(): Envelope
    {
        $isPower = $this->order->service?->code === 'utility_electricity';
        $hasToken = ! empty(($this->order->delivery ?? [])['token'] ?? null);

        return new Envelope(subject: $isPower && $hasToken
            ? 'Your electricity token from C-codit'
            : 'Your C-codit receipt: ' . ($this->order->service?->name ?? 'bill payment'));
    }

    public function content(): Content
    {
        return new Content(htmlString: $this->buildHtml());
    }

    private function e(?string $v): string
    {
        return htmlspecialchars((string) $v, ENT_QUOTES, 'UTF-8');
    }

    private function buildHtml(): string
    {
        $o        = $this->order;
        $delivery = $o->delivery ?? [];
        $req      = $o->request ?? [];
        $service  = $this->e($o->service?->name ?? 'Bill payment');
        $token    = (string) ($delivery['token'] ?? '');
        $digits   = preg_replace('/\s+/', '', $token);
        $pretty   = preg_match('/^\d{16,24}$/', $digits) ? trim(chunk_split($digits, 4, ' ')) : $token;
        $amount   = $this->e(number_format(((int) $o->amount_minor) / 100, 2) . ' ' . ($o->currency ?? 'USD'));
        $date     = $this->e($o->created_at?->timezone('Africa/Lagos')->format('j M Y, g:i A') . ' (WAT)');
        $url      = 'https://c-codit.com/orders/' . rawurlencode((string) $o->public_id);
        $year     = date('Y');

        $rows = [
            'Meter number' => $req['meter_number'] ?? null,
            'Meter type'   => isset($req['meter_type']) ? ucfirst((string) $req['meter_type']) : null,
            'Smartcard'    => $req['smartcard_number'] ?? null,
            'Phone number' => $req['phone_number'] ?? null,
            'Provider'     => isset($req['network']) ? strtoupper((string) $req['network']) : null,
            'Units'        => $delivery['units'] ?? null,
            'Amount'       => null, // printed separately (already escaped)
            'Reference'    => $delivery['reference'] ?? $o->provider_order_id,
            'Date'         => null,
        ];
        $rowHtml = '';
        foreach ($rows as $label => $value) {
            if ($label === 'Amount') {
                $rowHtml .= "<tr><td class=\"k\">Amount</td><td class=\"v\">{$amount}</td></tr>";
                continue;
            }
            if ($label === 'Date') {
                $rowHtml .= "<tr><td class=\"k\">Date</td><td class=\"v\">{$date}</td></tr>";
                continue;
            }
            if ($value === null || $value === '') {
                continue;
            }
            $rowHtml .= '<tr><td class="k">' . $this->e($label) . '</td><td class="v">' . $this->e((string) $value) . '</td></tr>';
        }

        $tokenBlock = '';
        if ($token !== '') {
            $tokenBlock = '<div class="token"><div class="tl">Electricity token</div><div class="tv">'
                . $this->e($pretty)
                . '</div><div class="th">Enter this token on your meter keypad.</div></div>';
        } elseif ($o->service?->code === 'utility_electricity' && ($req['meter_type'] ?? 'prepaid') !== 'postpaid') {
            $tokenBlock = '<p>Your payment went through, but the electricity company has not sent the token yet. '
                . 'Open your order on C-codit in a few minutes, or reply to this email with the reference below.</p>';
        }

        return <<<HTML
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>{$service} receipt</title>
<style>
  body{margin:0;padding:0;background:#f4f3ef;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,sans-serif}
  .wrap{max-width:560px;margin:32px auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #ecebe6}
  .head{padding:28px 32px 8px}
  .logo{font-size:20px;font-weight:700;color:#14121f}
  .body{padding:8px 32px 28px}
  h1{font-size:20px;font-weight:600;color:#14121f;margin:12px 0 6px}
  p{font-size:15px;line-height:1.6;color:#4b4858;margin:0 0 16px}
  .token{background:#eefbd0;border:2px solid #b7e34b;border-radius:14px;padding:18px;margin:18px 0}
  .tl{font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#4b4858;margin-bottom:6px}
  .tv{font-family:'SFMono-Regular',Menlo,Consolas,monospace;font-size:26px;font-weight:700;color:#14121f;letter-spacing:.06em;word-break:break-all}
  .th{font-size:13px;color:#4b4858;margin-top:6px}
  table{width:100%;border-collapse:collapse;margin:8px 0 20px}
  td{padding:9px 0;border-bottom:1px solid #f1f0ec;font-size:14px;vertical-align:top}
  .k{color:#7a7788;width:40%}
  .v{color:#14121f;font-weight:600;word-break:break-all}
  .btn{display:inline-block;background:#5f37f5;color:#fff!important;text-decoration:none;padding:12px 22px;border-radius:10px;font-size:14px;font-weight:600}
  .foot{padding:20px 32px;background:#faf9f6;font-size:12px;color:#8d8a99;text-align:center}
  .foot a{color:#8d8a99}
</style>
</head>
<body>
<div class="wrap">
  <div class="head"><div class="logo">C-codit</div></div>
  <div class="body">
    <h1>{$service}: payment successful</h1>
    {$tokenBlock}
    <table>{$rowHtml}</table>
    <a class="btn" href="{$url}">View this order</a>
  </div>
  <div class="foot">
    &copy; {$year} C-codit. This receipt was sent because a bill was paid from a C-codit wallet.<br>
    Questions? Reply to this email or write to <a href="mailto:support@c-codit.com">support@c-codit.com</a>.
  </div>
</div>
</body>
</html>
HTML;
    }
}

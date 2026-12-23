/**
 * /api/qpay/callback — server-to-server payment notification from QPay.
 *
 * WHY: access used to be granted ONLY when the buyer's browser polled /api/qpay/check.
 * Paying in a bank app (Messenger / Facebook in-app browsers drop the checkout page)
 * meant nobody ever confirmed the payment => no enrollment, no email.
 * QPay is already given `callback_url=/api/qpay/callback?order_id=...` on every invoice;
 * until now that URL returned 404.
 *
 * SAFETY (additive; live payment path):
 *   - Does NOT trust the callback. It only runs the EXISTING, unchanged /api/qpay/check
 *     logic, which asks QPay itself whether the invoice is paid. A forged call cannot
 *     grant access.
 *   - Idempotent: /api/qpay/check returns immediately for orders already paid.
 *   - Answers 200 "SUCCESS" (what QPay requires); 500 only when our check failed
 *     transiently so QPay may retry.
 *   - Accepts GET and POST (QPay sends GET with ?qpay_payment_id=..., order_id from our URL).
 */
import { NextRequest, NextResponse } from 'next/server';
import { GET as checkOrder } from '../check/route';

export const dynamic = 'force-dynamic';

async function handle(req: NextRequest) {
  const orderId = req.nextUrl.searchParams.get('order_id') ?? '';

  // Unknown / malformed id: acknowledge so QPay stops retrying, do nothing.
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) {
    return new NextResponse('SUCCESS', { status: 200, headers: { 'Content-Type': 'text/plain' } });
  }

  try {
    const url = new URL(req.url);
    const internal = new NextRequest(`${url.origin}/api/qpay/check?orderId=${encodeURIComponent(orderId)}`);
    const res = await checkOrder(internal);
    const data = await res.json().catch(() => ({})) as { ok?: boolean; paid?: boolean; error?: string };
    console.log('[qpay/callback]', orderId, JSON.stringify({ ok: data.ok, paid: data.paid, error: data.error }));

    // Order missing (404) => nothing to retry. Transient server errors => let QPay retry.
    if (res.status === 404) return new NextResponse('SUCCESS', { status: 200, headers: { 'Content-Type': 'text/plain' } });
    if (!data.ok) return new NextResponse('RETRY', { status: 500, headers: { 'Content-Type': 'text/plain' } });
    return new NextResponse('SUCCESS', { status: 200, headers: { 'Content-Type': 'text/plain' } });
  } catch (e) {
    console.error('[qpay/callback] failed:', e);
    return new NextResponse('RETRY', { status: 500, headers: { 'Content-Type': 'text/plain' } });
  }
}

export async function GET(req: NextRequest) { return handle(req); }
export async function POST(req: NextRequest) { return handle(req); }

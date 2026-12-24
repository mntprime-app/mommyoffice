import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { randomUUID } from 'crypto';

async function getQPayToken(): Promise<string> {
  const username = process.env.QPAY_USERNAME!;
  const password = process.env.QPAY_PASSWORD!;
  const credentials = Buffer.from(`${username}:${password}`).toString('base64');
  const res = await fetch('https://merchant.qpay.mn/v2/auth/token', {
    method: 'POST',
    headers: { 'Authorization': `Basic ${credentials}` },
  });
  if (!res.ok) throw new Error('QPay auth failed');
  const data = await res.json() as { access_token: string };
  return data.access_token;
}

async function sendWelcomeEmail(
  email: string,
  courseTitle: string,
  accessUrl: string,
  isLifetime: boolean,
  expiryDate: string | null
) {
  const accessNote = isLifetime
    ? 'Насан туршийн хандалт — дахин төлбөр шаардахгүй.'
    : `Хандалтын хугацаа: ${expiryDate} хүртэл.`;

  const fromName  = process.env.FROM_NAME  || 'MommyOffice';
  const fromEmail = process.env.FROM_EMAIL || 'hello@mommyoffice.com';

  const htmlContent = `<!DOCTYPE html>
<html lang="mn">
<head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/><link href="https://fonts.googleapis.com/css2?family=Noto+Sans:ital,wght@0,400;0,600;0,700;0,800&display=swap" rel="stylesheet"/></head>
<body style="margin:0;padding:0;background:#0d0d0d;font-family:'Noto Sans',Arial,Tahoma,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#0d0d0d;padding:40px 16px;">
<tr><td align="center">
<table width="520" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;width:100%;">

  <!-- Logo -->
  <tr><td align="center" style="padding-bottom:32px;">
    <img src="https://mommyoffice.com/logo.png"
         alt="MommyOffice"
         height="44"
         style="display:block;margin:0 auto;height:44px;width:auto;max-width:220px;border:0;"
         border="0" />
  </td></tr>

  <!-- Main card -->
  <tr><td style="background:#1a1a1a;border:1px solid #2a2a2a;border-radius:20px;overflow:hidden;">
    <div style="height:4px;background:linear-gradient(90deg,#00B5AD 0%,#06d6cd 100%);"></div>
    <div style="padding:40px 36px;">

      <!-- Icon -->
      <div style="text-align:center;margin-bottom:20px;">
        <div style="display:inline-block;background:rgba(0,181,173,0.12);border:1px solid rgba(0,181,173,0.3);border-radius:16px;padding:16px 20px;font-size:36px;line-height:1;">🎉</div>
      </div>

      <!-- Heading -->
      <h1 style="margin:0 0 8px;text-align:center;font-size:22px;font-weight:800;color:#ffffff;">
        Таны сургалт бэлэн боллоо!
      </h1>
      <p style="margin:0 0 6px;text-align:center;font-size:15px;font-weight:600;color:#00B5AD;">${courseTitle}</p>
      <p style="margin:0 0 28px;text-align:center;font-size:14px;color:#9ca3af;line-height:1.6;">
        Төлбөр амжилттай хүлээн авагдлаа. Доорх товчийг нэг удаа дарахад шууд хичээлдээ орно.
      </p>

      <!-- CTA button — single click, no OTP required -->
      <div style="text-align:center;margin-bottom:28px;">
        <a href="${accessUrl}" style="display:inline-block;background:linear-gradient(90deg,#00B5AD,#06d6cd);color:#ffffff;padding:16px 40px;border-radius:12px;text-decoration:none;font-weight:800;font-size:16px;letter-spacing:0.2px;">
          Хичээлдээ нэвтрэх →
        </a>
      </div>
      <p style="font-size:12px;color:#6b7280;text-align:center;margin:0 0 24px;line-height:1.6;">Товч ажиллахгүй бол хөтөч рүүгээ энэ хаягийг бичнэ үү: <span style="color:#9ca3af;">mommyoffice.com/mn/access</span></p>

      <!-- One-click info box -->
      <div style="background:rgba(0,181,173,0.06);border:1px solid rgba(0,181,173,0.18);border-radius:12px;padding:20px;margin-bottom:24px;">
        <div style="font-size:12px;font-weight:700;color:#00B5AD;margin-bottom:10px;text-transform:uppercase;letter-spacing:0.5px;">Нэг товшилтоор орно</div>
        <p style="font-size:13px;color:#d1d5db;margin:0;line-height:1.7;">
          Дээрх товч дарахад автоматаар нэвтэрч <strong style="color:#e5e5e5">${courseTitle}</strong> сургалтаа эхлүүлнэ. Нэмэлт код эсвэл нэвтрэх мэдээлэл шаардлагагүй.
        </p>
      </div>

      <!-- Access note -->
      <div style="background:rgba(0,181,173,0.06);border:1px solid rgba(0,181,173,0.15);border-radius:8px;padding:12px 16px;margin-bottom:20px;text-align:center;">
        <p style="margin:0;font-size:12px;color:#6b7280;">✅ ${accessNote}</p>
      </div>

      <div style="text-align:center;">
        <p style="font-size:12px;color:#4b5563;margin:0;line-height:1.6;">
          Энэ и-мэйлийг хүсээгүй бол үл тоомсорлоно уу.
        </p>
      </div>
    </div>
  </td></tr>

  <!-- Footer -->
  <tr><td align="center" style="padding-top:28px;">
    <p style="font-size:12px;color:#374151;margin:0;line-height:1.8;">
      © 2026 MommyOffice &nbsp;·&nbsp;
      <a href="mailto:info.mommyoffice@gmail.com" style="color:#00B5AD;text-decoration:none;">info.mommyoffice@gmail.com</a>
    </p>
  </td></tr>

</table>
</td></tr>
</table>
</body>
</html>`;

  try {
    await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': process.env.BREVO_API_KEY!,
      },
      body: JSON.stringify({
        sender: { name: fromName, email: fromEmail },
        to: [{ email }],
        subject: `Таны худалдаж авсан сургалтын эрх — ${courseTitle}`,
        htmlContent,
      }),
    });
  } catch (e) {
    console.error('[qpay/check] Brevo send failed:', e);
  }
}

export async function GET(req: NextRequest) {
  try {
    const orderId = req.nextUrl.searchParams.get('orderId');
    if (!orderId) {
      return NextResponse.json({ ok: false, error: 'Missing orderId' }, { status: 400 });
    }

    const supabase = await createAdminClient();
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://mommyoffice.com';

    // Fetch order
    const { data: order, error: orderErr } = await supabase
      .from('mo_orders')
      .select('id, status, qpay_invoice_id, course_id, buyer_email, amount, access_token, user_id')
      .eq('id', orderId)
      .single();

    if (orderErr || !order) {
      return NextResponse.json({ ok: false, error: 'Order not found' }, { status: 404 });
    }

    // Already paid — return immediately
    if (order.status === 'paid' && order.access_token) {
      return NextResponse.json({
        ok: true,
        paid: true,
        accessUrl: `${siteUrl}/mn/my-courses`,
      });
    }

    // Ask QPay — for EVERY invoice ever created for this order (the stored one plus any
    // earlier ones kept in mo_order_invoices by the resume page). A payment on any of them counts.
    const invoiceIds: string[] = [];
    if (order.qpay_invoice_id) invoiceIds.push(String(order.qpay_invoice_id));
    try {
      const { data: hist } = await supabase
        .from('mo_order_invoices')
        .select('qpay_invoice_id')
        .eq('order_id', orderId);
      for (const h of hist ?? []) {
        const id = String((h as { qpay_invoice_id: string }).qpay_invoice_id);
        if (id && !invoiceIds.includes(id)) invoiceIds.push(id);
      }
    } catch { /* table not created yet — fall back to the stored invoice only */ }

    const token = await getQPayToken();
    let checkData: { count: number; paid_amount: number } = { count: 0, paid_amount: 0 };
    let paidInvoiceId: string = String(order.qpay_invoice_id);
    for (const invId of invoiceIds) {
      const checkRes = await fetch('https://merchant.qpay.mn/v2/payment/check', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          object_type: 'INVOICE',
          object_id: invId,
          offset: { page_number: 1, page_limit: 100 },
        }),
      });
      if (!checkRes.ok) continue;
      const d = await checkRes.json() as { count: number; paid_amount: number };
      if (d.count > 0 && d.paid_amount >= order.amount) {
        checkData = d;
        paidInvoiceId = invId;
        break;
      }
    }

    if (checkData.count > 0 && checkData.paid_amount >= order.amount) {
      const accessToken = randomUUID();

      // ── Atomic claim (S66 fix) ───────────────────────────────────────────────
      // The checkout page polls every 3s and several requests can overlap while the first
      // one is still working. Previously each overlapping request granted access and sent
      // its own email (9+ duplicate emails). Now exactly ONE request wins this conditional
      // update; the others return "paid" without granting or emailing again.
      const { data: claimed } = await supabase
        .from('mo_orders')
        .update({ status: 'paid', paid_at: new Date().toISOString(), access_token: accessToken })
        .eq('id', orderId)
        .neq('status', 'paid')
        .select('id');

      if (!claimed || claimed.length === 0) {
        const { data: cur } = await supabase.from('mo_orders').select('access_token').eq('id', orderId).maybeSingle();
        const { data: cs } = await supabase.from('mo_courses').select('slug').eq('id', String(order.course_id)).maybeSingle();
        const curToken = (cur as { access_token?: string | null } | null)?.access_token;
        const curSlug = (cs as { slug?: string | null } | null)?.slug;
        return NextResponse.json({
          ok: true,
          paid: true,
          accessUrl: curToken && curSlug
            ? `${siteUrl}/api/auth/magic?t=${curToken}&order=${orderId}&slug=${curSlug}&locale=mn`
            : `${siteUrl}/mn/my-courses`,
        });
      }

      // Fetch course (include access_duration_days)
      const { data: course } = await supabase
        .from('mo_courses')
        .select('title_mn, slug, access_duration_days')
        .eq('id', String(order.course_id))
        .single();

      // Determine expiry: null = lifetime
      const durationDays = (course as Record<string, unknown> | null)?.access_duration_days as number | null;
      const isLifetime = !durationDays || durationDays === 0;
      let expiresAt: string | null = null;
      let expiryDateStr: string | null = null;
      if (!isLifetime) {
        const d = new Date();
        d.setDate(d.getDate() + durationDays!);
        expiresAt = d.toISOString();
        expiryDateStr = d.toISOString().split('T')[0];
      }

      // 1. Order status — already set atomically above (claim)

      // 2. Upsert enrollment
      await supabase.from('mo_enrollments').upsert({
        course_id: String(order.course_id),
        email: String(order.buyer_email),
        order_id: orderId,
      }, { onConflict: 'email,course_id' });

      // 3. Create access token (null expires_at = lifetime)
      await supabase.from('mo_access_tokens').insert({
        email: String(order.buyer_email),
        course_id: String(order.course_id),
        token: accessToken,
        expires_at: expiresAt,
      });

      // 4. Handle bulk siblings — find any pending orders sharing the same invoice
      const { data: siblings } = await supabase
        .from('mo_orders')
        .select('id, course_id, buyer_email, user_id')
        .eq('qpay_invoice_id', paidInvoiceId)
        .neq('id', orderId)
        .eq('status', 'pending');

      if (siblings?.length) {
        const paidAt = new Date().toISOString();
        for (const sib of siblings) {
          const sibToken = randomUUID();
          await supabase.from('mo_orders').update({
            status: 'paid',
            paid_at: paidAt,
            access_token: sibToken,
          }).eq('id', sib.id);

          await supabase.from('mo_enrollments').upsert({
            course_id: String(sib.course_id),
            email: String(sib.buyer_email),
            order_id: sib.id,
            ...(sib.user_id ? { user_id: sib.user_id } : {}),
          }, { onConflict: 'email,course_id' });

          await supabase.from('mo_access_tokens').insert({
            email: String(sib.buyer_email),
            course_id: String(sib.course_id),
            token: sibToken,
            expires_at: null, // lifetime (inherit policy from primary course)
          });
        }
      }

      const email = String(order.buyer_email);
      const orderUserId = (order as Record<string, unknown>).user_id as string | null;

      // ── Build magic link — one-click post-purchase access ────────────────
      // Uses the access_token UUID already stored in mo_orders as the auth credential.
      // /api/auth/magic validates it, sets mo_user_email cookie, redirects to learn page.
      const courseSlug = (course as Record<string, unknown> | null)?.slug as string | null;
      const magicUrl = courseSlug
        ? `${siteUrl}/api/auth/magic?t=${accessToken}&order=${orderId}&slug=${courseSlug}&locale=mn`
        : `${siteUrl}/mn/access?email=${encodeURIComponent(email)}`;

      // ── Scenario B: logged-in user ────────────────────────────────────────
      if (orderUserId) {
        await supabase.from('mo_enrollments').upsert({
          course_id: String(order.course_id),
          email: email,
          order_id: orderId,
          user_id: orderUserId,
        }, { onConflict: 'email,course_id' });

        // Send confirmation email with magic link
        if (course) {
          await sendWelcomeEmail(email, String(course.title_mn), magicUrl, isLifetime, expiryDateStr);
        }

        return NextResponse.json({
          ok: true,
          paid: true,
          accessUrl: magicUrl,
        });
      }

      // ── Scenario A: guest checkout — magic link in email ─────────────────
      if (course) {
        await sendWelcomeEmail(
          email,
          String(course.title_mn),
          magicUrl,
          isLifetime,
          expiryDateStr
        );
      }

      return NextResponse.json({
        ok: true,
        paid: true,
        accessUrl: magicUrl,
      });
    }

    return NextResponse.json({ ok: true, paid: false });
  } catch (err) {
    console.error('QPay check error:', err);
    return NextResponse.json({ ok: false, error: 'Server error' }, { status: 500 });
  }
}

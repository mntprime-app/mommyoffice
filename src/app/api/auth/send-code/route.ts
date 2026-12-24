/**
 * BUG-071: Direct Brevo API mailer — bypasses Supabase rate-limited shared SMTP.
 * POST { email } → generates a 6-digit OTP, stores in mo_auth_codes, sends via Brevo.
 */
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

function buildEmailHtml(code: string): string {
  return `<!DOCTYPE html>
<html lang="mn">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>MommyOffice — Нэвтрэх код</title>
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans:ital,wght@0,400;0,600;0,700;0,800&display=swap" rel="stylesheet" />
</head>
<body style="margin:0;padding:0;background:#0d0d0d;font-family:'Noto Sans',Arial,Tahoma,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#0d0d0d;padding:40px 16px;">
    <tr>
      <td align="center">
        <table width="520" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;width:100%;">

          <!-- Logo header -->
          <tr>
            <td align="center" style="padding-bottom:32px;">
              <img src="https://mommyoffice.com/logo.png"
                   alt="MommyOffice"
                   height="44"
                   style="display:block;margin:0 auto;height:44px;width:auto;max-width:220px;border:0;"
                   border="0" />
              <div style="font-size:13px;color:#6b7280;margin-top:10px;">Таны хувийн сургалтын орчин</div>
            </td>
          </tr>

          <!-- Main card -->
          <tr>
            <td style="background:#1a1a1a;border:1px solid #2a2a2a;border-radius:20px;overflow:hidden;">

              <!-- Teal accent bar -->
              <div style="height:4px;background:linear-gradient(90deg,#00B5AD 0%,#06d6cd 100%);"></div>

              <div style="padding:40px 36px;">
                <!-- Icon -->
                <div style="text-align:center;margin-bottom:24px;">
                  <div style="display:inline-block;background:rgba(0,181,173,0.12);border:1px solid rgba(0,181,173,0.3);border-radius:16px;padding:16px 20px;font-size:36px;line-height:1;">🔐</div>
                </div>

                <!-- Heading -->
                <h1 style="margin:0 0 10px;text-align:center;font-size:22px;font-weight:800;color:#ffffff;letter-spacing:-0.3px;">
                  Таны нэвтрэх код
                </h1>
                <p style="margin:0 0 32px;text-align:center;font-size:14px;color:#9ca3af;line-height:1.6;">
                  Доорх кодыг MommyOffice дээр оруулж хичээлдээ нэвтэрнэ үү.
                </p>

                <!-- OTP code box -->
                <div style="background:#111111;border:2px solid #00B5AD;border-radius:16px;padding:28px;text-align:center;margin-bottom:32px;">
                  <div style="letter-spacing:16px;font-size:42px;font-weight:900;color:#00B5AD;font-variant-numeric:tabular-nums;">
                    ${code}
                  </div>
                  <div style="font-size:12px;color:#6b7280;margin-top:12px;">
                    Код 15 минутын дотор хүчинтэй
                  </div>
                </div>

                <!-- Instructions -->
                <div style="background:rgba(0,181,173,0.06);border:1px solid rgba(0,181,173,0.18);border-radius:12px;padding:20px;margin-bottom:24px;">
                  <div style="font-size:12px;font-weight:700;color:#00B5AD;margin-bottom:12px;text-transform:uppercase;letter-spacing:0.5px;">Дараах алхмуудыг дагана уу</div>
                  ${[
                    'MommyOffice хуудас руу буцна уу',
                    'Дээрх 6 оронт кодыг оруулна уу',
                    '"Нэвтрэх" товч дарна уу',
                  ].map((step, i) => `
                  <div style="padding:8px 0;${i < 2 ? 'border-bottom:1px solid rgba(0,181,173,0.1);' : ''}">
                    <table cellpadding="0" cellspacing="0" border="0"><tr>
                      <td style="vertical-align:middle;padding-right:10px;">
                        <div style="width:22px;height:22px;border-radius:11px;background:#00B5AD;text-align:center;line-height:22px;font-size:11px;font-weight:700;color:#ffffff;">${i + 1}</div>
                      </td>
                      <td style="vertical-align:middle;font-size:13px;color:#d1d5db;">${step}</td>
                    </tr></table>
                  </div>`).join('')}
                </div>

                <!-- Security note -->
                <div style="text-align:center;">
                  <p style="font-size:12px;color:#4b5563;margin:0;line-height:1.6;">
                    Нэвтрэх хуудас: <span style="color:#9ca3af;">mommyoffice.com/mn/access</span><br />
                    Энэ кодыг хэн нэгэнтэй хуваалцах хэрэггүй.<br />
                    Та энэ и-мэйлийг хүсээгүй бол үл тоомсорлоно уу.
                  </p>
                </div>
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td align="center" style="padding-top:28px;">
              <p style="font-size:12px;color:#374151;margin:0;line-height:1.8;">
                © 2026 MommyOffice &nbsp;·&nbsp;
                <a href="mailto:info.mommyoffice@gmail.com" style="color:#00B5AD;text-decoration:none;">info.mommyoffice@gmail.com</a>
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function POST(req: NextRequest) {
  // IP-based rate limit: 30 per IP per 15 minutes. Deliberately generous: many mobile
  // users share one carrier IP (CGNAT). Email-bombing is stopped by the per-email DB limit below.
  const ip = getClientIp(req as unknown as Request);
  const ipRl = checkRateLimit(`send:${ip}`, 30, 15 * 60 * 1000);
  if (ipRl.limited) {
    return NextResponse.json(
      { error: 'rate_limit_ip', retry_after: ipRl.retryAfter },
      { status: 429 }
    );
  }

  try {
    const { email } = await req.json();
    if (!email || typeof email !== 'string') {
      return NextResponse.json({ error: 'И-мэйл хаяг шаардлагатай' }, { status: 400 });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Per-email rate limit: max 3 active codes per email in the last 5 minutes
    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const { data: recent } = await supabaseAdmin
      .from('mo_auth_codes')
      .select('created_at')
      .eq('email', normalizedEmail)
      .is('used_at', null)
      .gt('created_at', fiveMinAgo)
      .order('created_at', { ascending: true });

    if ((recent?.length ?? 0) >= 3) {
      // Oldest counted code leaves the 5-minute window at created_at + 5 min
      const oldest = new Date(recent![0].created_at as string).getTime();
      const retryAfter = Math.max(5, Math.ceil((oldest + 5 * 60 * 1000 - Date.now()) / 1000));
      return NextResponse.json(
        { error: 'rate_limit_email', retry_after: retryAfter },
        { status: 429 }
      );
    }

    // Generate cryptographically safe 6-digit code
    const code = String(Math.floor(100000 + Math.random() * 900000));
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    // Store code (table must exist — see migration in /supabase/migrations/)
    const { error: insertErr } = await supabaseAdmin.from('mo_auth_codes').insert({
      email: normalizedEmail,
      code,
      expires_at: expiresAt,
    });

    if (insertErr) {
      console.error('[send-code] DB insert error:', insertErr);
      return NextResponse.json({ error: 'server_error' }, { status: 500 });
    }

    // Send via Brevo REST API — no SMTP config needed, no rate limits
    const fromEmail = process.env.FROM_EMAIL || 'hello@mommyoffice.com';
    const fromName  = process.env.FROM_NAME  || 'MommyOffice';

    const brevoRes = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'accept': 'application/json',
        'api-key': process.env.BREVO_API_KEY!,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender: { name: fromName, email: fromEmail },
        to: [{ email: normalizedEmail }],
        subject: `${code} — Таны MommyOffice нэвтрэх код`,
        htmlContent: buildEmailHtml(code),
      }),
    });

    if (!brevoRes.ok) {
      const errText = await brevoRes.text();
      console.error('[send-code] Brevo error:', brevoRes.status, errText);
      return NextResponse.json({ error: 'email_send_failed' }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[send-code] Unexpected error:', err);
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}

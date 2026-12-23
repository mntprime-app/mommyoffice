'use client';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { InAppBrowserNotice } from '@/components/ui/InAppBrowserNotice';

interface Course {
  id: string;
  slug: string;
  title_mn: string;
  title_en: string | null;
  cover_image_url: string | null;
  price: number;
  original_price: number | null;
  category: string | null;
  access_duration_days?: number | null;
}

interface CheckoutViewProps {
  locale: string;
  course: Course;
}

type Step = 'form' | 'qr' | 'success';

const CAT_GRADIENTS: Record<string, string> = {
  'Эрүүл мэнд':    'linear-gradient(135deg,#0d3720,#1a6b3a)',
  'Гоо сайхан':    'linear-gradient(135deg,#1a0d37,#4a1a6b)',
  'Хоол тэжээл':   'linear-gradient(135deg,#0d2137,#1a4a6b)',
  'Гэр бүл':       'linear-gradient(135deg,#0d2537,#1a5a6b)',
  'Бизнес':        'linear-gradient(135deg,#371a0d,#6b3a1a)',
  'Хувийн хөгжил': 'linear-gradient(135deg,#1a1a0d,#3d3d15)',
  'default':       'linear-gradient(135deg,#1a1a2e,#2d1b4e)',
};

export function CheckoutView({ locale, course }: CheckoutViewProps) {
  const [step, setStep] = useState<Step>('form');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [emailLocked, setEmailLocked] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // QR state
  const [orderId, setOrderId] = useState('');
  const [qrImage, setQrImage] = useState('');
  const [deepLinks, setDeepLinks] = useState<{ name: string; logo: string; link: string }[]>([]);
  const [, setChecking] = useState(false);
  const checkingRef = useRef(false);   // S66: state in a setInterval closure is stale => requests overlapped
  const [accessUrl, setAccessUrl] = useState('');
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Scenario B: detect active session → record login state for success-screen branching
  // Email field is intentionally NOT pre-filled — always blank so any buyer can type their own
  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user) {
        setEmailLocked(true);
        setUserId(data.session.user.id);
        // Pre-fill name from user_metadata if available
        const meta = data.session.user.user_metadata as Record<string, string> | undefined;
        if (meta?.first_name || meta?.last_name) {
          setName([meta.first_name, meta.last_name].filter(Boolean).join(' '));
        }
      }
    });
  }, []);

  // Poll every 3s once QR is shown
  useEffect(() => {
    if (step === 'qr' && orderId) {
      const tick = async () => {
        if (checkingRef.current) return;
        checkingRef.current = true;
        setChecking(true);
        try {
          const res = await fetch(`/api/qpay/check?orderId=${orderId}`);
          const data = await res.json() as { ok: boolean; paid: boolean; accessUrl?: string };
          if (data.ok && data.paid && data.accessUrl) {
            if (pollRef.current) clearInterval(pollRef.current);
            setAccessUrl(data.accessUrl);
            setStep('success');
          }
        } catch { /* keep polling */ }
        finally { checkingRef.current = false; setChecking(false); }
      };
      pollRef.current = setInterval(tick, 3000);
      // S66: phones pause timers while the bank app is in front — check at once on return
      const onBack = () => { if (document.visibilityState === 'visible') tick(); };
      document.addEventListener('visibilitychange', onBack);
      window.addEventListener('focus', onBack);
      window.addEventListener('pageshow', onBack);
      return () => {
        if (pollRef.current) clearInterval(pollRef.current);
        document.removeEventListener('visibilitychange', onBack);
        window.removeEventListener('focus', onBack);
        window.removeEventListener('pageshow', onBack);
      };
    }
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [step, orderId]);  // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-redirect logged-in users to the magic link (sets cookie + goes to course).
  // S66: moved here from below the early returns — a hook after `if (step===...) return`
  // changed the hook count on the success render and crashed the page ("This page couldn't load").
  useEffect(() => {
    if (step === 'success' && emailLocked && accessUrl) {
      const timer = setTimeout(() => {
        window.location.href = accessUrl;
      }, 1800);
      return () => clearTimeout(timer);
    }
  }, [step, emailLocked, accessUrl]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!email.includes('@')) { setError('И-мэйл хаяг буруу байна'); return; }
    if (phone.replace(/\D/g, '').length < 8) { setError('Утасны дугаар буруу байна'); return; }

    setSubmitting(true);
    try {
      const res = await fetch('/api/qpay/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: course.slug, buyerName: name, buyerEmail: email, buyerPhone: phone, userId }),
      });
      const data = await res.json() as {
        ok: boolean; error?: string;
        orderId?: string; qrImage?: string; deepLinks?: { name: string; logo: string; link: string }[];
      };
      if (!data.ok) {
        setError(data.error || 'Алдаа гарлаа. Дахин оролдоно уу.');
        return;
      }
      setOrderId(data.orderId!);
      setQrImage(data.qrImage!);
      setDeepLinks(data.deepLinks || []);
      // Remove from cart
      try {
        const cart: string[] = JSON.parse(localStorage.getItem('mo_cart') || '[]');
        localStorage.setItem('mo_cart', JSON.stringify(cart.filter(s => s !== course.slug)));
        window.dispatchEvent(new Event('storage'));
      } catch { /* ignore */ }
      setStep('qr');
    } catch {
      setError('Сервертэй холбогдоход алдаа гарлаа. Дахин оролдоно уу.');
    } finally {
      setSubmitting(false);
    }
  }

  const grad = CAT_GRADIENTS[course.category || ''] || CAT_GRADIENTS.default;
  const title = locale === 'mn' ? course.title_mn : (course.title_en || course.title_mn);
  const discount = course.original_price && course.original_price > course.price
    ? Math.round(((course.original_price - course.price) / course.original_price) * 100)
    : 0;

  // ── ORDER SUMMARY CARD ──────────────────────────────────────────────────────
  const OrderSummary = () => (
    <div style={{ background: '#1a1a1a', border: '1px solid #222', borderRadius: '14px', overflow: 'hidden' }}>
      {/* Course thumb */}
      <div style={{ height: '160px', background: grad, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {course.cover_image_url
          ? <img src={course.cover_image_url} alt={title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          : <span style={{ fontSize: '52px', opacity: 0.4 }}>🎓</span>}
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(26,26,26,0.8) 0%, transparent 60%)' }} />
      </div>
      <div style={{ padding: '20px' }}>
        <p style={{ fontSize: '16px', fontWeight: 700, color: '#e5e5e5', margin: '0 0 16px', lineHeight: 1.4 }}>{title}</p>
        <div style={{ borderTop: '1px solid #2a2a2a', paddingTop: '14px' }}>
          {course.original_price && course.original_price > course.price && (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
              <span style={{ fontSize: '13px', color: '#666' }}>Жагсаалтын үнэ</span>
              <span style={{ fontSize: '13px', color: '#555', textDecoration: 'line-through' }}>₮{course.original_price.toLocaleString()}</span>
            </div>
          )}
          {discount > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
              <span style={{ fontSize: '13px', color: '#22c55e' }}>Хөнгөлөлт ({discount}%)</span>
              <span style={{ fontSize: '13px', color: '#22c55e' }}>-₮{(course.original_price! - course.price).toLocaleString()}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '10px', borderTop: '1px solid #2a2a2a', marginTop: '6px' }}>
            <span style={{ fontSize: '15px', fontWeight: 700, color: '#e5e5e5' }}>Нийт дүн</span>
            <span style={{ fontSize: '20px', fontWeight: 800, color: '#00B5AD' }}>₮{course.price.toLocaleString()}</span>
          </div>
        </div>
        <div style={{ marginTop: '16px', padding: '10px 14px', background: 'rgba(0,181,173,0.07)', borderRadius: '8px', border: '1px solid rgba(0,181,173,0.15)' }}>
          <p style={{ fontSize: '12px', color: '#888', margin: 0, lineHeight: 1.6 }}>
            ✅ Нэг удаагийн төлбөр — {(!course.access_duration_days || course.access_duration_days === 0) ? 'насан туршийн эрх' : `${course.access_duration_days} өдрийн эрх`}<br />
            ✅ Хандалтын холбоосыг и-мэйлээр илгээнэ<br />
            ✅ QPay аппаар хялбарчлан төлнө
          </p>
        </div>
      </div>
    </div>
  );

  // ── STEP: FORM ──────────────────────────────────────────────────────────────
  if (step === 'form') return (
    <div className="mo-checkout-wrap" style={{ maxWidth: '920px', margin: '0 auto', padding: '3rem 2rem', boxSizing: 'border-box' }}>
      <Link href={`/${locale}/courses/${course.slug}`} style={{ fontSize: '13px', color: '#666', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px', marginBottom: '2rem' }}>
        ← Буцах
      </Link>
      <h1 style={{ fontSize: '26px', fontWeight: 800, color: '#e5e5e5', margin: '0 0 2rem' }}>🛒 Захиалга өгөх</h1>

      <div className="mo-checkout-grid">
        {/* Guest form */}
        <div>
          <div style={{ background: '#1a1a1a', border: '1px solid #222', borderRadius: '14px', padding: '28px' }}>
            <h2 style={{ fontSize: '17px', fontWeight: 700, color: '#e5e5e5', margin: '0 0 20px' }}>Мэдээллээ оруулна уу</h2>

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <span style={{ fontSize: '13px', fontWeight: 600, color: '#aaa' }}>Нэр (заавал биш)</span>
                <input
                  type="text" value={name} onChange={e => setName(e.target.value)}
                  placeholder="Таны нэр"
                  style={{ padding: '12px 16px', borderRadius: '8px', border: '1px solid #2a2a2a', background: '#111', color: '#e5e5e5', fontSize: '15px', outline: 'none' }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <span style={{ fontSize: '13px', fontWeight: 600, color: '#aaa' }}>И-мэйл хаяг <span style={{ color: '#ef4444' }}>*</span></span>
                <input
                  type="email" value={email} onChange={e => setEmail(e.target.value)}
                  placeholder="example@gmail.com" required autoComplete="email"
                  style={{ padding: '12px 16px', borderRadius: '8px', border: '1px solid #2a2a2a', background: '#111', color: '#e5e5e5', fontSize: '15px', outline: 'none', cursor: 'text' }}
                />
                <span style={{ fontSize: '11px', color: '#555' }}>
                  Хандалтын холбоосыг энэ хаяг руу илгээнэ
                </span>
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <span style={{ fontSize: '13px', fontWeight: 600, color: '#aaa' }}>Утасны дугаар <span style={{ color: '#ef4444' }}>*</span></span>
                <input
                  type="tel" value={phone} onChange={e => setPhone(e.target.value)}
                  placeholder="99xxxxxx" required
                  style={{ padding: '12px 16px', borderRadius: '8px', border: '1px solid #2a2a2a', background: '#111', color: '#e5e5e5', fontSize: '15px', outline: 'none' }}
                />
                <span style={{ fontSize: '11px', color: '#555' }}>QPay нэхэмжлэл хүлээн авахад ашиглана</span>
              </label>

              {error && (
                <div style={{ padding: '10px 14px', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: '8px' }}>
                  <p style={{ fontSize: '13px', color: '#ef4444', margin: 0 }}>⚠️ {error}</p>
                </div>
              )}

              <button
                type="submit" disabled={submitting}
                style={{
                  marginTop: '8px', padding: '14px', borderRadius: '8px',
                  background: submitting ? '#0a6b68' : '#00B5AD',
                  border: 'none', color: '#fff', fontWeight: 800, fontSize: '16px',
                  cursor: submitting ? 'not-allowed' : 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                  boxShadow: submitting ? 'none' : '0 4px 20px rgba(0,181,173,0.3)',
                  transition: 'background 0.2s',
                }}
              >
                {submitting ? (
                  <><span style={{ animation: 'spin 1s linear infinite', display: 'inline-block' }}>⟳</span> QPay QR үүсгэж байна...</>
                ) : (
                  <>QPay-р төлөх — ₮{course.price.toLocaleString()}</>
                )}
              </button>
            </form>
          </div>

          {/* Trust signals */}
          <div style={{ display: 'flex', gap: '16px', marginTop: '16px', flexWrap: 'wrap' }}>
            {['🔒 Аюулгүй төлбөр', '📧 Нэн даруй хандалт',
               (!course.access_duration_days || course.access_duration_days === 0)
                 ? '♾️ Хугацаагүй эрх'
                 : `📅 ${course.access_duration_days} өдрийн эрх`,
             ].map(t => (
              <span key={t} style={{ fontSize: '12px', color: '#555', fontWeight: 600 }}>{t}</span>
            ))}
          </div>
        </div>

        {/* Order summary */}
        <OrderSummary />
      </div>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        .mo-checkout-grid { display: grid; grid-template-columns: 1fr 320px; gap: 2.5rem; align-items: flex-start; }
        input:focus { border-color: #00B5AD !important; box-shadow: 0 0 0 3px rgba(0,181,173,0.15); }
        @media (max-width: 700px) {
          .mo-checkout-wrap { padding: 1.5rem 1rem !important; box-sizing: border-box; }
          .mo-checkout-grid { grid-template-columns: 1fr !important; gap: 1.5rem !important; }
        }
      `}</style>
    </div>
  );

  // ── STEP: QR ─────────────────────────────────────────────────────────────────
  if (step === 'qr') return (
    <div className="mo-checkout-wrap" style={{ maxWidth: '960px', margin: '0 auto', padding: '3rem 2rem' }}>
      <h1 style={{ fontSize: '26px', fontWeight: 800, color: '#e5e5e5', margin: '0 0 0.4rem' }}>Төлбөр хийх</h1>
      <p style={{ fontSize: '15px', color: '#00B5AD', fontWeight: 700, margin: '0 0 1.8rem' }}>₮{course.price.toLocaleString()} нийт дүн</p>

      {/* ── DESKTOP layout: QR hero left, OrderSummary right ── */}
      <div className="mo-qr-desktop-wrap">

        {/* Desktop left: QR hero + steps + polling */}
        <div className="mo-qr-desktop-left">
          {/* QR hero — big, centered */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', background: '#1a1a1a', border: '1px solid #2a2a2a', borderRadius: '20px', padding: '32px 24px 24px' }}>
            <p style={{ fontSize: '13px', fontWeight: 700, color: '#aaa', margin: '0 0 20px', letterSpacing: '0.5px', textTransform: 'uppercase' }}>Утасны аппаараа скан хийнэ үү</p>
            <div style={{ background: '#fff', borderRadius: '16px', padding: '20px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 48px rgba(0,181,173,0.3)' }}>
              {qrImage ? (
                <img src={`data:image/png;base64,${qrImage}`} alt="QPay QR" style={{ width: '260px', height: '260px', display: 'block' }} />
              ) : (
                <div style={{ width: '260px', height: '260px', background: '#f5f5f5', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '8px' }}>
                  <span style={{ fontSize: '2rem' }}>⟳</span>
                  <span style={{ fontSize: '13px', color: '#999' }}>QR ачааллаж байна...</span>
                </div>
              )}
            </div>
            <p style={{ fontSize: '16px', fontWeight: 800, color: '#111', margin: '16px 0 4px', background: '#fff', padding: '8px 20px', borderRadius: '8px' }}>₮{course.price.toLocaleString()} төлнө үү</p>
            <p style={{ fontSize: '12px', color: '#888', margin: 0 }}>1. QPay апп нээх → 2. QR скан → 3. Баталгаажуулах</p>
          </div>

          {/* Polling */}
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '10px', color: '#555', fontSize: '13px', marginTop: '16px' }}>
            <span style={{ animation: 'pulse 1.5s ease-in-out infinite', display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', background: '#00B5AD', flexShrink: 0 }} />
            Төлбөрийг хүлээж байна... (автоматаар шалгаж байна)
          </div>

          {/* Bank apps — desktop: secondary small note, mobile: hidden (shown in mobile section below) */}
          {deepLinks.length > 0 && (
            <div className="mo-desktop-bank-hint" style={{ marginTop: '16px', background: '#141414', border: '1px solid #222', borderRadius: '12px', padding: '14px 16px' }}>
              <p style={{ fontSize: '11px', color: '#555', margin: '0 0 10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.4px' }}>Банкны аппаас нэвтрэх (гар утас)</p>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                {deepLinks.map((dl) => (
                  <a key={dl.name} href={dl.link} rel="noopener noreferrer"
                    style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 10px', borderRadius: '8px', background: '#1e1e1e', border: '1px solid #2a2a2a', textDecoration: 'none', fontSize: '11px', color: '#777', fontWeight: 500 }}>
                    {dl.logo && <img src={dl.logo} alt={dl.name} style={{ width: '18px', height: '18px', borderRadius: '4px' }} />}
                    {dl.name}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        <OrderSummary />
      </div>

      {/* ── MOBILE layout: bank apps grid FIRST, QR below ── */}
      <div className="mo-qr-mobile-wrap">
        <InAppBrowserNotice />
        {/* Bank apps — 3-col grid, primary action on mobile */}
        {deepLinks.length > 0 && (
          <div style={{ background: '#1a1a1a', border: '1px solid #2a2a2a', borderRadius: '16px', padding: '18px 14px 14px', marginBottom: '20px' }}>
            <p style={{ fontSize: '14px', fontWeight: 700, color: '#e5e5e5', margin: '0 0 4px', textAlign: 'center' }}>Банкны аппликейшнээр</p>
            <p style={{ fontSize: '11px', color: '#555', textAlign: 'center', margin: '0 0 14px' }}>Аппаа нээгээд нэхэмжлэлийг баталгаажуулна уу</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
              {deepLinks.map((dl) => (
                <a key={dl.name} href={dl.link} rel="noopener noreferrer"
                  style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '7px', padding: '12px 6px', borderRadius: '12px', background: '#242424', border: '1px solid #333', textDecoration: 'none', fontSize: '11px', color: '#ccc', fontWeight: 600, textAlign: 'center' }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = '#00B5AD'; e.currentTarget.style.background = 'rgba(0,181,173,0.08)'; }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = '#333'; e.currentTarget.style.background = '#242424'; }}
                >
                  {dl.logo
                    ? <img src={dl.logo} alt={dl.name} style={{ width: '44px', height: '44px', borderRadius: '10px', objectFit: 'cover', display: 'block' }} />
                    : <div style={{ width: '44px', height: '44px', borderRadius: '10px', background: '#333', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '20px' }}>🏦</div>
                  }
                  <span style={{ lineHeight: 1.3, wordBreak: 'break-word' }}>{dl.name}</span>
                </a>
              ))}
            </div>
          </div>
        )}

        {/* QR — centered, secondary on mobile */}
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
          <div style={{ background: '#fff', borderRadius: '16px', padding: '20px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px', boxShadow: '0 4px 24px rgba(0,181,173,0.15)' }}>
            {qrImage ? (
              <img src={`data:image/png;base64,${qrImage}`} alt="QPay QR" style={{ width: '200px', height: '200px', display: 'block' }} />
            ) : (
              <div style={{ width: '200px', height: '200px', background: '#f5f5f5', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '8px' }}>
                <span style={{ fontSize: '2rem' }}>⟳</span>
                <span style={{ fontSize: '12px', color: '#999' }}>QR ачааллаж байна...</span>
              </div>
            )}
            <p style={{ fontSize: '13px', fontWeight: 700, color: '#222', margin: 0, textAlign: 'center' }}>₮{course.price.toLocaleString()} · QR скан</p>
          </div>
        </div>

        {/* Polling */}
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '10px', color: '#555', fontSize: '13px', marginBottom: '16px' }}>
          <span style={{ animation: 'pulse 1.5s ease-in-out infinite', display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', background: '#00B5AD', flexShrink: 0 }} />
          Төлбөрийг хүлээж байна...
        </div>

        {/* Order summary on mobile */}
        <OrderSummary />
      </div>

      <style>{`
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.3} }

        /* Desktop: 2-col grid, QR hero left, summary right */
        .mo-qr-desktop-wrap { display: grid; grid-template-columns: 1fr 320px; gap: 2.5rem; align-items: flex-start; }
        .mo-qr-desktop-left { display: flex; flex-direction: column; gap: 0; }
        .mo-desktop-bank-hint { display: block; }
        .mo-qr-mobile-wrap { display: none; }

        /* Mobile: hide desktop layout, show mobile layout */
        @media (max-width: 700px) {
          .mo-qr-desktop-wrap { display: none; }
          .mo-qr-mobile-wrap { display: block; }
        }
      `}</style>
    </div>
  );

  // ── STEP: SUCCESS ─────────────────────────────────────────────────────────────
  // (The auto-redirect useEffect lives with the other hooks near the top of the
  //  component — hooks must never come after the early returns above.)

  return (
    <div style={{ maxWidth: '560px', margin: '5rem auto', padding: '2rem', textAlign: 'center' }}>
      <div style={{ fontSize: '4rem', marginBottom: '20px', animation: 'bounce 0.6s ease' }}>🎉</div>
      <h1 style={{ fontSize: '28px', fontWeight: 800, color: '#e5e5e5', margin: '0 0 12px' }}>Төлбөр амжилттай!</h1>

      {emailLocked ? (
        /* Scenario B — logged-in user: auto-redirecting to course via magic link */
        <>
          <p style={{ fontSize: '16px', color: '#888', lineHeight: 1.7, marginBottom: '28px' }}>
            Хичээлийн эрх нэмэгдлээ. Хичээлд шилжиж байна...
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '24px' }}>
            <span style={{ animation: 'spin 1s linear infinite', display: 'inline-block', fontSize: '24px', color: '#00B5AD' }}>⟳</span>
          </div>
          {accessUrl && (
            <a href={accessUrl} style={{
              display: 'inline-block', padding: '14px 36px',
              background: '#00B5AD', color: '#fff', borderRadius: '10px',
              fontWeight: 800, fontSize: '16px', textDecoration: 'none',
              boxShadow: '0 4px 20px rgba(0,181,173,0.35)',
            }}>
              Хичээлдээ нэвтрэх →
            </a>
          )}
        </>
      ) : (
        /* Scenario A — guest: magic link sent to email, one click to enter */
        <>
          <p style={{ fontSize: '16px', color: '#888', lineHeight: 1.7, marginBottom: '24px' }}>
            <strong style={{ color: '#e5e5e5' }}>{email}</strong> хаяг руу<br />
            хандалтын и-мэйл илгээгдлээ.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: '360px', margin: '0 auto' }}>
            <div style={{ background: 'rgba(0,181,173,0.12)', border: '1px solid rgba(0,181,173,0.4)', borderRadius: '12px', padding: '18px 20px', textAlign: 'left' }}>
              <p style={{ margin: '0 0 10px', fontSize: 14, color: '#fff', fontWeight: 700 }}>
                📬 И-мэйлийг нээгээд нэг товш!
              </p>
              <p style={{ margin: 0, fontSize: 13, color: '#aaa', lineHeight: 1.7 }}>
                И-мэйл дэх <strong style={{ color: '#00B5AD' }}>"Хичээлдээ нэвтрэх →"</strong> товчийг дарахад автоматаар нэвтэрч хичээлдээ шууд орно. Нэмэлт код шаардлагагүй.
              </p>
            </div>
            <Link href={`/${locale}/my-courses`} style={{ display: 'block', padding: '12px 28px', background: 'transparent', color: '#6b7280', borderRadius: '10px', fontWeight: 500, fontSize: '13px', textDecoration: 'none', border: '1px solid #2a2a2a', textAlign: 'center' }}>
              Миний хичээлүүд →
            </Link>
          </div>
        </>
      )}

      <style>{`
        @keyframes bounce { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-12px)} }
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}

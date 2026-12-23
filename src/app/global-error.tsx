'use client';

/**
 * Last-resort error boundary (S66) — fires only if the root layout itself fails.
 * Must render its own <html>/<body>. Inline styles only; no app imports.
 */
export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  if (typeof console !== 'undefined') console.error('[app/global-error]', error?.message, error?.digest);

  return (
    <html lang="mn">
      <body style={{ margin: 0, background: '#0a0a0a', fontFamily: 'system-ui, sans-serif' }}>
        <div style={{
          minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '24px', boxSizing: 'border-box',
        }}>
          <div style={{ maxWidth: '420px', width: '100%', textAlign: 'center' }}>
            <div style={{ fontSize: '44px', marginBottom: '12px' }}>⚠️</div>
            <h1 style={{ color: '#e5e5e5', fontSize: '22px', fontWeight: 800, margin: '0 0 10px' }}>
              Хуудсыг ачаалж чадсангүй
            </h1>
            <p style={{ color: '#9ca3af', fontSize: '14px', lineHeight: 1.7, margin: '0 0 24px' }}>
              Түр зуурын алдаа гарлаа. Хэрэв та төлбөр хийсэн бол хандалтын холбоос
              таны и-мэйлд очно (Spam хавтсыг мөн шалгана уу).
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                width: '100%', background: '#00B5AD', color: '#fff', border: 'none',
                borderRadius: '10px', padding: '14px 24px', fontSize: '15px',
                fontWeight: 700, cursor: 'pointer', marginBottom: '10px',
              }}
            >
              Дахин ачаалах
            </button>
            <a
              href="/mn/my-courses"
              style={{
                display: 'block', color: '#d1d5db', border: '1px solid #2a2a2a',
                borderRadius: '10px', padding: '13px 24px', fontSize: '14px',
                fontWeight: 600, textDecoration: 'none',
              }}
            >
              Миний хичээлүүд
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}

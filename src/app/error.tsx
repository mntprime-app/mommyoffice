'use client';
import { useEffect } from 'react';

/**
 * Route-level error boundary (S66). Replaces Next.js's generic English
 * "This page couldn't load" screen with a Mongolian screen that is never a dead end.
 * Uses plain <a> links and window.location (no router) so it works even if the app state is broken.
 */
export default function Error({
  error,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[app/error]', error?.message, error?.digest);
  }, [error]);

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: '#0a0a0a', padding: '24px', boxSizing: 'border-box',
    }}>
      <div style={{ maxWidth: '420px', width: '100%', textAlign: 'center' }}>
        <div style={{ fontSize: '44px', marginBottom: '12px' }}>⚠️</div>
        <h1 style={{ color: '#e5e5e5', fontSize: '22px', fontWeight: 800, margin: '0 0 10px' }}>
          Хуудсыг ачаалж чадсангүй
        </h1>
        <p style={{ color: '#9ca3af', fontSize: '14px', lineHeight: 1.7, margin: '0 0 24px' }}>
          Түр зуурын алдаа гарлаа. Хэрэв та төлбөр хийсэн бол санаа зовох хэрэггүй —
          хандалтын холбоос таны и-мэйлд очно (Spam хавтсыг мөн шалгана уу).
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              background: '#00B5AD', color: '#fff', border: 'none', borderRadius: '10px',
              padding: '14px 24px', fontSize: '15px', fontWeight: 700, cursor: 'pointer',
            }}
          >
            Дахин ачаалах
          </button>
          <a
            href="/mn/my-courses"
            style={{
              display: 'block', background: 'transparent', color: '#d1d5db',
              border: '1px solid #2a2a2a', borderRadius: '10px', padding: '13px 24px',
              fontSize: '14px', fontWeight: 600, textDecoration: 'none',
            }}
          >
            Миний хичээлүүд
          </a>
        </div>
      </div>
    </div>
  );
}

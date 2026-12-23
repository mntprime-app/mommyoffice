'use client';
/**
 * InAppBrowserNotice — shown on the mobile checkout ONLY inside Messenger / Facebook /
 * Instagram / TikTok / Line / WeChat in-app browsers.
 *
 * Why: those browsers replace the checkout page when a bank app opens, so the page that
 * waits for payment confirmation is lost (user sees "This page couldn't load" on return).
 * The payment itself still completes and the access email is still sent, but the buyer
 * gets no on-screen confirmation. Advising a real browser avoids that.
 * Renders nothing in normal browsers. Additive; no effect on the payment logic.
 */
import { useEffect, useState } from 'react';

export function InAppBrowserNotice() {
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      setShow(/FBAN|FBAV|FB_IAB|FBIOS|Messenger|Instagram|Line\/|MicroMessenger|TikTok|musical_ly/i.test(navigator.userAgent));
    } catch { /* ignore */ }
  }, []);

  if (!show) return null;

  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { /* ignore */ }
  }

  return (
    <div style={{ background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.35)', borderRadius: '12px', padding: '12px 14px', marginBottom: '16px' }}>
      <p style={{ fontSize: '13px', fontWeight: 700, color: '#fbbf24', margin: '0 0 4px' }}>⚠️ Chrome / Safari дээр нээхийг зөвлөж байна</p>
      <p style={{ fontSize: '12px', color: '#d1d5db', margin: '0 0 8px', lineHeight: 1.55 }}>
        Messenger/Facebook доторх хөтөч банкны апп руу шилжихэд энэ хуудас алдагдаж болно. Төлбөр хийсэн бол хандалтын холбоос и-мэйлээр автоматаар ирнэ (Spam хавтсыг шалгаарай).
      </p>
      <button type="button" onClick={() => void copy()}
        style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid rgba(251,191,36,0.5)', background: 'transparent', color: '#fbbf24', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}>
        {copied ? '✓ Хуулагдлаа — Chrome дээр буулгаарай' : '🔗 Хаяг хуулах'}
      </button>
    </div>
  );
}

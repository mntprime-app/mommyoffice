// Renders the real ResumeCheckoutView. Regression test for the S66 resume-invoice bug:
//  A) normal resume: QR shown, poll finds payment -> success
//  B) earlier invoice already paid (paymentDetected, no QR): shows "verifying" and reaches success
//  C) no QR and nothing detected: shows the retry screen (never a blank/crash)
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { ResumeCheckoutView } from '__TARGET__';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let paidAfter = 0;
let calls = 0;
globalThis.fetch = async (url) => {
  if (String(url).includes('/api/qpay/check')) {
    calls++;
    return { json: async () => ({ ok: true, paid: calls > paidAfter, accessUrl: '/api/auth/magic?t=x' }) };
  }
  return { json: async () => ({}) };
};
const errors = [];
console.error = (...a) => { errors.push(String(a[0]).slice(0, 200)); };

const base = { locale: 'mn', orderId: 'o1', courseTitle: 'Тест', courseSlug: 't', amount: 15000,
  buyerName: 'A', buyerEmail: 'abcd@gmail.com', deepLinks: [] };

async function scenario(props, wait) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => { root.render(<ResumeCheckoutView {...base} {...props} />); });
  const first = el.textContent;
  await act(async () => { await new Promise((r) => setTimeout(r, wait)); });
  const later = el.textContent;
  await act(async () => { root.unmount(); });
  return { first, later };
}

export async function run() {
  const r = { ok: false, thrown: null, hookErrors: [] };
  try {
    calls = 0; paidAfter = 1;           // A: first immediate check unpaid, next paid
    const a = await scenario({ qrImage: 'QR' }, 3400);
    const aOk = a.first.includes('QR кодыг уншуулж') && a.later.includes('Төлбөр амжилттай');
    calls = 0; paidAfter = 0;           // B: paid immediately
    const b = await scenario({ qrImage: '', paymentDetected: true }, 300);
    const bOk = b.later.includes('Төлбөр амжилттай');
    calls = 0; paidAfter = 99;
    const c = await scenario({ qrImage: '' }, 100);
    const cOk = c.later.includes('Дахин оролдох') && calls === 0;
    Object.assign(r, { aOk, bOk, cOk, ok: aOk && bOk && cOk });
  } catch (e) { r.thrown = String(e && e.message).slice(0, 200); }
  r.hookErrors = errors.filter((e) => /hooks/i.test(e));
  r.ok = r.ok && !r.thrown && r.hookErrors.length === 0;
  return r;
}

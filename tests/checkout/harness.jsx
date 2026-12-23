// Renders a real checkout component and walks form -> qr -> success.
// Regression test for BUG-109 (hook after early returns crashed the success render).
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { CheckoutView } from '__TARGET__';

const course = {
  id: 'c1', slug: 'test-course', title_mn: 'Тест', title_en: null, cover_image_url: null,
  price: 15000, original_price: 40000, category: null, access_duration_days: 90,
};
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.includes('/api/qpay/create')) {
    return { json: async () => ({ ok: true, orderId: 'o1', qrImage: 'QR', deepLinks: [{ name: 'Bank', logo: '', link: 'bank://pay' }] }) };
  }
  if (u.includes('/api/qpay/check')) {
    return { json: async () => ({ ok: true, paid: true, accessUrl: '/api/auth/magic?t=x' }) };
  }
  return { json: async () => ({}) };
};

const errors = [];
console.error = (...a) => { errors.push(String(a[0]).slice(0, 200)); };

export async function run() {
  const el = document.getElementById('root');
  const root = createRoot(el);
  const setVal = (input, v) => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, v);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  };
  const result = { reachedQR: false, showsSuccess: false, thrown: null, hookErrors: [] };
  try {
    await act(async () => { root.render(<CheckoutView locale="mn" course={course} />); });
    await act(async () => { setVal(el.querySelector('input[type=email]'), 'a@b.com'); });
    const phone = el.querySelector('input[type=tel]') || [...el.querySelectorAll('input')].filter((i) => i.type !== 'email' && i.type !== 'checkbox').pop();
    await act(async () => { setVal(phone, '99112233'); });
    await act(async () => { el.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); });
    result.reachedQR = el.textContent.includes('төлнө үү');
    await act(async () => { await new Promise((r) => setTimeout(r, 3400)); }); // one poll tick -> paid
    result.showsSuccess = el.textContent.includes('Төлбөр амжилттай');
  } catch (e) {
    result.thrown = String(e && e.message).slice(0, 200);
  }
  result.hookErrors = errors.filter((e) => /hooks/i.test(e));
  return result;
}

'use client';
/**
 * CourseHandoutsManager — "Гарын авлага" admin panel, embedded under the course edit form.
 *
 * Non-regression: self-contained. Has its OWN actions and state; it does not read or
 * write the course form, course_outline_mn, or any existing table. It is rendered
 * OUTSIDE the course <form>, so saving the course is unaffected.
 *
 * Upload flow (avoids the server-action body limit):
 *   1) createHandoutUpload()  → signed upload token (admin-checked)
 *   2) browser uploads straight to the private `course-handouts` bucket
 *   3) addFileHandout()       → registers the row
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  listHandoutsAdmin, createHandoutUpload, addFileHandout, addLinkHandout,
  updateHandout, deleteHandout, type AdminHandout,
} from '@/app/actions/discussion-admin';

const TEAL = '#00B5AD';
const card: React.CSSProperties = { background: '#1a1a1a', border: '1px solid #2a2a2a', borderRadius: '14px', padding: '1.25rem' };
const inp: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', background: '#111', border: '1px solid #2a2a2a',
  borderRadius: '8px', color: '#e5e5e5', padding: '9px 12px', fontSize: '13px',
};
const btn = (primary = false): React.CSSProperties => ({
  padding: '8px 14px', borderRadius: '8px', fontSize: '12px', fontWeight: 700, cursor: 'pointer',
  border: primary ? 'none' : '1px solid #333', background: primary ? TEAL : 'transparent', color: primary ? '#fff' : '#aaa',
});

function fmtBytes(b: number | null): string {
  if (!b) return '';
  return b < 1024 * 1024 ? `${(b / 1024).toFixed(0)} KB` : `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

export function CourseHandoutsManager({ courseId }: { courseId: string }) {
  const [items, setItems] = useState<AdminHandout[]>([]);
  const [migrated, setMigrated] = useState(true);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [fileTitle, setFileTitle] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');

  const reload = useCallback(async () => {
    const r = await listHandoutsAdmin(courseId);
    setItems(r.handouts ?? []);
    setMigrated(r.migrated !== false);
  }, [courseId]);

  useEffect(() => { void reload(); }, [reload]);

  async function uploadFile() {
    const file = fileRef.current?.files?.[0];
    if (!file) { setMsg({ ok: false, text: 'Файл сонгоно уу' }); return; }
    const title = (fileTitle || file.name.replace(/\.[^.]+$/, '')).trim();
    setBusy(true); setMsg(null);
    try {
      const up = await createHandoutUpload(courseId, file.name, file.size);
      if ('error' in up && up.error) { setMsg({ ok: false, text: up.error }); return; }
      const { path, token } = up as { path: string; token: string };
      const supabase = createClient();
      const { error: upErr } = await supabase.storage.from('course-handouts').uploadToSignedUrl(path, token, file, { contentType: file.type || undefined });
      if (upErr) { setMsg({ ok: false, text: `Upload алдаа: ${upErr.message}` }); return; }
      const res = await addFileHandout({ courseId, title, path, fileName: file.name, fileSize: file.size, mimeType: file.type });
      if ('error' in res && res.error) { setMsg({ ok: false, text: res.error }); return; }
      setMsg({ ok: true, text: '✅ Гарын авлага нэмэгдлээ' });
      setFileTitle(''); if (fileRef.current) fileRef.current.value = '';
      await reload();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Алдаа гарлаа' });
    } finally { setBusy(false); }
  }

  async function addLink() {
    setBusy(true); setMsg(null);
    const res = await addLinkHandout({ courseId, title: linkTitle, url: linkUrl });
    if ('error' in res && res.error) setMsg({ ok: false, text: res.error });
    else { setMsg({ ok: true, text: '✅ Холбоос нэмэгдлээ' }); setLinkTitle(''); setLinkUrl(''); await reload(); }
    setBusy(false);
  }

  async function toggle(h: AdminHandout) {
    await updateHandout(h.id, { isActive: !h.isActive });
    await reload();
  }
  async function rename(h: AdminHandout) {
    const t = window.prompt('Шинэ гарчиг', h.title);
    if (t && t.trim()) { await updateHandout(h.id, { title: t }); await reload(); }
  }
  async function remove(h: AdminHandout) {
    if (!window.confirm(`"${h.title}" гарын авлагыг устгах уу? (Файл бүрмөсөн устна)`)) return;
    const res = await deleteHandout(h.id);
    if ('error' in res && res.error) setMsg({ ok: false, text: res.error });
    await reload();
  }

  return (
    <div style={{ ...card, marginTop: '1.5rem' }}>
      <h2 style={{ fontSize: '15px', fontWeight: 800, color: '#fff', margin: '0 0 4px' }}>📎 Гарын авлага</h2>
      <p style={{ fontSize: '12px', color: '#6b7280', margin: '0 0 14px' }}>
        Энэ сургалтад бүртгэлтэй сурагчид /learn хуудсан дээрх &quot;Гарын авлага&quot; табаас татаж авна. Файл (PDF, Word, Excel, PowerPoint, зураг; ≤25MB) эсвэл https холбоос.
      </p>

      {!migrated && (
        <p style={{ fontSize: '12px', color: '#fbbf24', background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.3)', borderRadius: '8px', padding: '10px 12px' }}>
          ⚠️ Migration хараахан ажиллаагүй байна. Supabase SQL Editor дээр <code>docs/sql/mo_course_discussion_handouts_migration.sql</code>-ийг ажиллуулна уу.
        </p>
      )}

      {/* Existing */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
        {items.length === 0 && migrated && <p style={{ fontSize: '12px', color: '#555', margin: 0 }}>Одоогоор гарын авлага байхгүй.</p>}
        {items.map(h => (
          <div key={h.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', background: '#111', border: '1px solid #262626', borderRadius: '10px', padding: '10px 12px', opacity: h.isActive ? 1 : 0.55 }}>
            <span style={{ fontSize: '18px' }}>{h.kind === 'link' ? '🔗' : '📄'}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: '13px', fontWeight: 600, color: '#e5e5e5', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.title}</div>
              <div style={{ fontSize: '11px', color: '#666' }}>
                {h.kind === 'file' ? `${h.fileName ?? ''} ${fmtBytes(h.fileSize)}` : h.url}
                {!h.isActive && ' · нуусан'}
              </div>
            </div>
            <button type="button" style={btn()} onClick={() => void rename(h)}>Нэр</button>
            <button type="button" style={btn()} onClick={() => void toggle(h)}>{h.isActive ? 'Нуух' : 'Харуулах'}</button>
            <button type="button" style={{ ...btn(), color: '#f87171', borderColor: 'rgba(239,68,68,0.3)' }} onClick={() => void remove(h)}>Устгах</button>
          </div>
        ))}
      </div>

      {/* Add file */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '8px', alignItems: 'end', marginBottom: '10px' }}>
        <div>
          <label style={{ fontSize: '11px', color: '#888' }}>Файл</label>
          <input ref={fileRef} type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,.jpg,.jpeg,.png" style={{ ...inp, padding: '7px 10px' }} />
        </div>
        <div>
          <label style={{ fontSize: '11px', color: '#888' }}>Гарчиг (заавал биш)</label>
          <input value={fileTitle} onChange={e => setFileTitle(e.target.value)} maxLength={120} placeholder="Жишээ: 1-р долоо хоногийн даалгавар" style={inp} />
        </div>
        <button type="button" disabled={busy || !migrated} style={btn(true)} onClick={() => void uploadFile()}>{busy ? '...' : '＋ Файл нэмэх'}</button>
      </div>

      {/* Add link */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '8px', alignItems: 'end' }}>
        <div>
          <label style={{ fontSize: '11px', color: '#888' }}>Холбоосны гарчиг</label>
          <input value={linkTitle} onChange={e => setLinkTitle(e.target.value)} maxLength={120} style={inp} />
        </div>
        <div>
          <label style={{ fontSize: '11px', color: '#888' }}>https:// холбоос (жишээ: Google Drive)</label>
          <input value={linkUrl} onChange={e => setLinkUrl(e.target.value)} placeholder="https://" style={inp} />
        </div>
        <button type="button" disabled={busy || !migrated} style={btn(true)} onClick={() => void addLink()}>＋ Холбоос нэмэх</button>
      </div>

      {msg && <p style={{ fontSize: '12px', margin: '12px 0 0', color: msg.ok ? TEAL : '#f87171' }}>{msg.text}</p>}
    </div>
  );
}

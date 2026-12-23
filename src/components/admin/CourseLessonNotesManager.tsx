'use client';
/**
 * CourseLessonNotesManager — "Тэмдэглэл" admin panel (teacher notes per lesson).
 * Non-regression: self-contained, rendered OUTSIDE the course <form>; own actions only.
 * Writes only mo_lesson_notes. Never touches course_outline_mn.
 */
import { useCallback, useEffect, useState } from 'react';
import { listLessonsForNotes, saveLessonNote } from '@/app/actions/discussion-admin';

const TEAL = '#00B5AD';
const inp: React.CSSProperties = {
  width: '100%', boxSizing: 'border-box', background: '#111', border: '1px solid #2a2a2a',
  borderRadius: '8px', color: '#e5e5e5', padding: '9px 12px', fontSize: '13px', fontFamily: 'inherit',
};

export function CourseLessonNotesManager({ courseId }: { courseId: string }) {
  const [lessons, setLessons] = useState<{ key: string; title: string; section: string }[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [migrated, setMigrated] = useState(true);
  const [sel, setSel] = useState('');
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const r = await listLessonsForNotes(courseId);
    setLessons(r.lessons ?? []); setNotes(r.notes ?? {}); setMigrated(r.migrated !== false);
  }, [courseId]);
  useEffect(() => { void reload(); }, [reload]);

  function pick(key: string) { setSel(key); setText(notes[key] ?? ''); setMsg(null); }

  async function save() {
    if (!sel) { setMsg({ ok: false, text: 'Хичээл сонгоно уу' }); return; }
    setBusy(true); setMsg(null);
    const res = await saveLessonNote(courseId, sel, text);
    if ('error' in res && res.error) setMsg({ ok: false, text: res.error });
    else { setMsg({ ok: true, text: text.trim() ? '✅ Тэмдэглэл хадгалагдлаа' : '✅ Тэмдэглэл устгагдлаа' }); await reload(); }
    setBusy(false);
  }

  return (
    <div style={{ background: '#1a1a1a', border: '1px solid #2a2a2a', borderRadius: '14px', padding: '1.25rem', marginTop: '1.5rem' }}>
      <h2 style={{ fontSize: '15px', fontWeight: 800, color: '#fff', margin: '0 0 4px' }}>📝 Тэмдэглэл (багшийн)</h2>
      <p style={{ fontSize: '12px', color: '#6b7280', margin: '0 0 14px' }}>
        Хичээл бүрт багшийн тэмдэглэл бичнэ. Сурагч /learn дээр тухайн хичээлийг үзэхэд &quot;Тэмдэглэл&quot; таб харагдана. Хоосон хадгалбал тэмдэглэл устна.
      </p>
      {!migrated && (
        <p style={{ fontSize: '12px', color: '#fbbf24', background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.3)', borderRadius: '8px', padding: '10px 12px' }}>
          ⚠️ Migration ажиллаагүй байна: <code>docs/sql/mo_lesson_notes_migration.sql</code>
        </p>
      )}
      <select value={sel} onChange={e => pick(e.target.value)} style={{ ...inp, marginBottom: '10px' }}>
        <option value="">— Хичээл сонгох —</option>
        {lessons.map(l => (
          <option key={l.key} value={l.key}>{notes[l.key] ? '📝 ' : ''}{l.section ? `${l.section} › ` : ''}{l.title}</option>
        ))}
      </select>
      <textarea value={text} onChange={e => setText(e.target.value)} rows={8} maxLength={8000} disabled={!sel}
        placeholder="Багшийн тэмдэглэл, түлхүүр санаа, даалгавар, хэрэгтэй товчлуурууд..." style={{ ...inp, resize: 'vertical' }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px' }}>
        <span style={{ fontSize: '11px', color: '#666' }}>{text.length}/8000 · энгийн текст (шинэ мөр хадгалагдана)</span>
        <button type="button" disabled={busy || !sel || !migrated} onClick={() => void save()}
          style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: TEAL, color: '#fff', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}>
          {busy ? '...' : 'Хадгалах'}
        </button>
      </div>
      {msg && <p style={{ fontSize: '12px', margin: '10px 0 0', color: msg.ok ? TEAL : '#f87171' }}>{msg.text}</p>}
    </div>
  );
}

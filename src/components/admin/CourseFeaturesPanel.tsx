'use client';
/**
 * CourseFeaturesPanel — one place for the teacher to choose which /learn tabs students see.
 * Non-regression: self-contained, rendered OUTSIDE the course <form>. Writes only
 * mo_course_features (+ mo_discussion_settings via the existing setDiscussionMode).
 */
import { useCallback, useEffect, useState } from 'react';
import { getCourseFeaturesAdmin, setCourseFeature, setDiscussionMode } from '@/app/actions/discussion-admin';

const TEAL = '#00B5AD';
type Mode = 'off' | 'open' | 'locked';

function Switch({ on, onChange, disabled }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)}
      style={{
        width: '44px', height: '24px', borderRadius: '999px', border: 'none', cursor: disabled ? 'not-allowed' : 'pointer',
        background: on ? TEAL : '#3a3a3a', position: 'relative', flexShrink: 0, transition: 'background .15s',
      }}>
      <span style={{ position: 'absolute', top: '3px', left: on ? '23px' : '3px', width: '18px', height: '18px', borderRadius: '50%', background: '#fff', transition: 'left .15s' }} />
    </button>
  );
}

export function CourseFeaturesPanel({ courseId }: { courseId: string }) {
  const [f, setF] = useState({ qaMode: 'off' as Mode, handouts: true, notes: true, overview: true });
  const [migrated, setMigrated] = useState(true);
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    const r = await getCourseFeaturesAdmin(courseId);
    setF({ qaMode: r.qaMode, handouts: r.handouts, notes: r.notes, overview: r.overview });
    setMigrated(r.migrated !== false);
  }, [courseId]);
  useEffect(() => { void load(); }, [load]);

  async function toggle(key: 'handouts' | 'notes' | 'overview', v: boolean) {
    setMsg(''); setF(p => ({ ...p, [key]: v }));
    const r = await setCourseFeature(courseId, key, v);
    if ('error' in r && r.error) { setMsg(r.error); await load(); }
  }
  async function changeQa(mode: Mode) {
    setMsg(''); setF(p => ({ ...p, qaMode: mode }));
    const r = await setDiscussionMode(courseId, mode);
    if ('error' in r && r.error) { setMsg(r.error); await load(); }
  }

  const row = (title: string, hint: string, control: React.ReactNode) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px', padding: '12px 0', borderTop: '1px solid #232323' }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: '13px', fontWeight: 700, color: '#e5e5e5' }}>{title}</div>
        <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '2px' }}>{hint}</div>
      </div>
      {control}
    </div>
  );

  return (
    <div style={{ background: '#1a1a1a', border: '1px solid #2a2a2a', borderRadius: '14px', padding: '1.25rem', marginTop: '1.5rem' }}>
      <h2 style={{ fontSize: '15px', fontWeight: 800, color: '#fff', margin: '0 0 4px' }}>🎛️ Суралцагчид харагдах хэсгүүд</h2>
      <p style={{ fontSize: '12px', color: '#6b7280', margin: '0 0 10px' }}>
        /learn хуудсан дээрх табуудыг энэ сургалтад асаах / унтраах. Унтраасан ч агуулга устахгүй, дахин асаахад буцаж гарна. Хадгалах товч шаардлагагүй.
      </p>
      {!migrated && (
        <p style={{ fontSize: '12px', color: '#fbbf24', background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.3)', borderRadius: '8px', padding: '10px 12px' }}>
          ⚠️ Migration ажиллаагүй байна: <code>docs/sql/mo_course_features_migration.sql</code>
        </p>
      )}
      {row('💬 Асуулт & Хариулт', 'Идэвхгүй = таб харагдахгүй · Нээлттэй = бичиж болно · Түгжсэн = зөвхөн унших',
        <select value={f.qaMode} onChange={e => void changeQa(e.target.value as Mode)}
          style={{ background: '#111', color: f.qaMode === 'off' ? '#888' : TEAL, border: '1px solid #2a2a2a', borderRadius: '8px', padding: '7px 10px', fontSize: '12px' }}>
          <option value="off">Идэвхгүй (Off)</option>
          <option value="open">Нээлттэй (Open)</option>
          <option value="locked">Түгжсэн (Locked)</option>
        </select>)}
      {row('📎 Гарын авлага', 'Идэвхгүй бол сурагчид таб болон файлыг харахгүй', <Switch on={f.handouts} onChange={v => void toggle('handouts', v)} disabled={!migrated} />)}
      {row('📝 Тэмдэглэл', 'Идэвхгүй бол багшийн тэмдэглэлүүд харагдахгүй', <Switch on={f.notes} onChange={v => void toggle('notes', v)} disabled={!migrated} />)}
      {row('📖 Хичээлийн тайлбар', 'Хичээлийн дугаар, багшийн нэр харуулах таб', <Switch on={f.overview} onChange={v => void toggle('overview', v)} disabled={!migrated} />)}
      {msg && <p style={{ fontSize: '12px', color: '#f87171', margin: '10px 0 0' }}>{msg}</p>}
    </div>
  );
}

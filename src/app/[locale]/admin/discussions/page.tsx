'use client';
/**
 * /admin/discussions — course Q&A moderation + per-course mode (Off / Open / Locked).
 *
 * Non-regression: new page. Uses only actions from discussion-admin.ts
 * (new tables). Soft delete / restore only; never touches course_outline_mn.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  listCourseDiscussionModes, setDiscussionMode, listDiscussionPosts,
  setPostStatus, adminReply, unansweredSummary, listLessonsForNotes, type AdminPost,
} from '@/app/actions/discussion-admin';

type Mode = 'off' | 'open' | 'locked';
type CourseRow = { id: string; title: string; slug: string; mode: Mode };
type Filter = 'all' | 'unanswered' | 'deleted';

const TEAL = '#00B5AD';
const card: React.CSSProperties = { background: '#1a1a1a', border: '1px solid #2a2a2a', borderRadius: '14px', padding: '1.25rem' };
const btn = (primary = false): React.CSSProperties => ({
  padding: '6px 12px', borderRadius: '8px', fontSize: '12px', fontWeight: 700, cursor: 'pointer',
  border: primary ? 'none' : '1px solid #333', background: primary ? TEAL : 'transparent', color: primary ? '#fff' : '#aaa',
});
const MODE_LABEL: Record<Mode, string> = { off: 'Идэвхгүй (Off)', open: 'Нээлттэй (Open)', locked: 'Түгжсэн — зөвхөн унших (Locked)' };

function fmt(iso: string) {
  const d = new Date(iso); const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export default function AdminDiscussionsPage() {
  const params = useParams();
  const locale = (params?.locale as string) || 'mn';

  const [courses, setCourses] = useState<CourseRow[]>([]);
  const [migrated, setMigrated] = useState(true);
  const [courseId, setCourseId] = useState('');
  const [filter, setFilter] = useState<Filter>('unanswered');
  const [posts, setPosts] = useState<AdminPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [replyFor, setReplyFor] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');

  const [counts, setCounts] = useState<{ total: number; byCourse: Record<string, number> }>({ total: 0, byCourse: {} });
  const [lessons, setLessons] = useState<{ key: string; title: string; section: string }[]>([]);
  const [lessonKey, setLessonKey] = useState('');

  const courseTitle = useMemo(() => Object.fromEntries(courses.map(c => [c.id, c.title])), [courses]);
  const lessonTitle = useMemo(() => Object.fromEntries(lessons.map(l => [l.key, l.title])), [lessons]);

  const loadCounts = useCallback(async () => { setCounts(await unansweredSummary()); }, []);

  // Lesson picker only for a single course (lesson keys are per course)
  useEffect(() => {
    setLessonKey('');
    if (!courseId) { setLessons([]); return; }
    void listLessonsForNotes(courseId).then(r => setLessons(r.lessons ?? []));
  }, [courseId]);

  const loadCourses = useCallback(async () => {
    const r = await listCourseDiscussionModes();
    setCourses(r.courses ?? []);
    setMigrated(r.migrated !== false);
  }, []);

  const loadPosts = useCallback(async () => {
    setLoading(true);
    const r = await listDiscussionPosts({ courseId: courseId || undefined, filter });
    setPosts(r.posts ?? []);
    if ('error' in r && r.error) setMsg(r.error);
    setLoading(false);
  }, [courseId, filter]);

  useEffect(() => { void loadCourses(); }, [loadCourses]);
  useEffect(() => { void loadPosts(); }, [loadPosts]);
  useEffect(() => { void loadCounts(); }, [loadCounts]);

  // Auto-refresh every 30s while the tab is visible (new student questions appear without clicking ↻)
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') { void loadPosts(); void loadCounts(); }
    }, 30000);
    return () => clearInterval(t);
  }, [loadPosts, loadCounts]);

  async function changeMode(c: CourseRow, mode: Mode) {
    setMsg('');
    const r = await setDiscussionMode(c.id, mode);
    if ('error' in r && r.error) setMsg(r.error);
    else setCourses(prev => prev.map(x => x.id === c.id ? { ...x, mode } : x));
  }

  async function toggleDelete(p: AdminPost) {
    const next = p.status === 'visible' ? 'deleted' : 'visible';
    if (next === 'deleted' && !window.confirm('Энэ бичлэгийг устгах уу? (Дараа нь сэргээж болно)')) return;
    const r = await setPostStatus(p.id, next);
    if ('error' in r && r.error) setMsg(r.error); else { await loadPosts(); await loadCounts(); }
  }

  async function sendReply(parentId: string) {
    const r = await adminReply(parentId, replyText);
    if ('error' in r && r.error) { setMsg(r.error); return; }
    setReplyFor(null); setReplyText(''); await loadPosts(); await loadCounts();
  }

  const visiblePosts = lessonKey ? posts.filter(p => p.lessonKey === lessonKey) : posts;
  const threads = visiblePosts.filter(p => !p.parentId);
  const repliesOf = (id: string) => posts.filter(p => p.parentId === id).reverse();
  // In the "deleted" view, replies can appear without their parent in the list
  const orphanReplies = filter === 'deleted' ? visiblePosts.filter(p => p.parentId) : [];

  return (
    <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '2rem 1.5rem' }}>
      <div style={{ fontSize: '13px', color: '#6b7280', marginBottom: '0.4rem' }}>
        <Link href={`/${locale}/admin`} style={{ color: TEAL, textDecoration: 'none' }}>Admin</Link> / Асуулт &amp; Хариулт
      </div>
      <h1 style={{ fontSize: '1.5rem', fontWeight: 800, color: '#fff', margin: '0 0 1.25rem' }}>💬 Сургалтын Асуулт &amp; Хариулт</h1>

      {!migrated && (
        <p style={{ fontSize: '13px', color: '#fbbf24', background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.3)', borderRadius: '10px', padding: '12px 14px' }}>
          ⚠️ Migration хараахан ажиллаагүй байна. Supabase SQL Editor дээр <code>docs/sql/mo_course_discussion_handouts_migration.sql</code>-ийг ажиллуулна уу. Тэр хүртэл сурагчдад Q&amp;A харагдахгүй.
        </p>
      )}
      {msg && <p style={{ fontSize: '12px', color: '#f87171' }}>{msg}</p>}

      {/* Modes */}
      <div style={{ ...card, marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '14px', fontWeight: 800, color: '#fff', margin: '0 0 10px' }}>Сургалт бүрийн горим</h2>
        {courses.map(c => (
          <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', padding: '8px 0', borderTop: '1px solid #232323' }}>
            <span style={{ fontSize: '13px', color: '#e5e5e5' }}>{c.title}</span>
            <select value={c.mode} onChange={e => void changeMode(c, e.target.value as Mode)} disabled={!migrated}
              style={{ background: '#111', color: c.mode === 'off' ? '#888' : TEAL, border: '1px solid #2a2a2a', borderRadius: '8px', padding: '6px 10px', fontSize: '12px' }}>
              {(['off', 'open', 'locked'] as Mode[]).map(m => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}
            </select>
          </div>
        ))}
      </div>

      {/* Moderation */}
      <div style={card}>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '14px' }}>
          <select value={courseId} onChange={e => setCourseId(e.target.value)}
            style={{ background: '#111', color: '#e5e5e5', border: '1px solid #2a2a2a', borderRadius: '8px', padding: '7px 10px', fontSize: '12px' }}>
            <option value="">Бүх сургалт</option>
            {courses.map(c => <option key={c.id} value={c.id}>{c.title}{counts.byCourse[c.id] ? ` (${counts.byCourse[c.id]})` : ''}</option>)}
          </select>
          {courseId && (
            <select value={lessonKey} onChange={e => setLessonKey(e.target.value)}
              style={{ background: '#111', color: '#e5e5e5', border: '1px solid #2a2a2a', borderRadius: '8px', padding: '7px 10px', fontSize: '12px', maxWidth: '260px' }}>
              <option value="">Бүх хичээл</option>
              {lessons.map(l => <option key={l.key} value={l.key}>{l.title}</option>)}
            </select>
          )}
          {(['unanswered', 'all', 'deleted'] as Filter[]).map(f => (
            <button key={f} type="button" onClick={() => setFilter(f)}
              style={{ ...btn(), borderColor: filter === f ? TEAL : '#333', color: filter === f ? TEAL : '#aaa' }}>
              {f === 'unanswered' ? 'Хариулаагүй' : f === 'all' ? 'Бүгд' : 'Устгасан'}
              {f === 'unanswered' && counts.total > 0 && (
                <span style={{ marginLeft: '6px', background: '#ef4444', color: '#fff', borderRadius: '999px', padding: '1px 7px', fontSize: '10px' }}>
                  {courseId ? (counts.byCourse[courseId] || 0) : counts.total}
                </span>
              )}
            </button>
          ))}
          <button type="button" style={btn()} onClick={() => void loadPosts()}>↻</button>
        </div>

        {loading && <p style={{ color: '#666', fontSize: '13px' }}>Ачааллаж байна...</p>}
        {!loading && posts.length === 0 && <p style={{ color: '#666', fontSize: '13px' }}>Бичлэг алга.</p>}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {threads.map(t => (
            <div key={t.id} style={{ background: '#111', border: '1px solid #262626', borderRadius: '10px', padding: '12px 14px', opacity: t.status === 'deleted' ? 0.6 : 1 }}>
              <Meta p={t} course={courseTitle[t.courseId]} lesson={t.lessonKey ? lessonTitle[t.lessonKey] : undefined} />
              <p style={{ fontSize: '13px', color: '#d4d4d4', margin: '6px 0 8px', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{t.body}</p>
              <div style={{ display: 'flex', gap: '8px' }}>
                {t.status === 'visible' && <button type="button" style={btn(true)} onClick={() => { setReplyFor(replyFor === t.id ? null : t.id); setReplyText(''); }}>Хариулах</button>}
                <button type="button" style={{ ...btn(), color: t.status === 'visible' ? '#f87171' : TEAL }} onClick={() => void toggleDelete(t)}>
                  {t.status === 'visible' ? 'Устгах' : 'Сэргээх'}
                </button>
              </div>

              {filter !== 'deleted' && repliesOf(t.id).map(r => (
                <div key={r.id} style={{ marginTop: '10px', marginLeft: '14px', paddingLeft: '12px', borderLeft: '2px solid #262626', opacity: r.status === 'deleted' ? 0.6 : 1 }}>
                  <Meta p={r} />
                  <p style={{ fontSize: '13px', color: '#d4d4d4', margin: '4px 0', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{r.body}</p>
                  <button type="button" style={{ ...btn(), color: r.status === 'visible' ? '#f87171' : TEAL }} onClick={() => void toggleDelete(r)}>
                    {r.status === 'visible' ? 'Устгах' : 'Сэргээх'}
                  </button>
                </div>
              ))}

              {replyFor === t.id && (
                <div style={{ marginTop: '10px' }}>
                  <textarea value={replyText} onChange={e => setReplyText(e.target.value)} rows={3} maxLength={1500}
                    placeholder='"MommyOffice баг" нэрээр хариулна...'
                    style={{ width: '100%', boxSizing: 'border-box', background: '#161616', border: '1px solid #2a2a2a', borderRadius: '8px', color: '#e5e5e5', padding: '10px', fontSize: '13px' }} />
                  <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                    <button type="button" style={btn(true)} onClick={() => void sendReply(t.id)}>Илгээх</button>
                    <button type="button" style={btn()} onClick={() => setReplyFor(null)}>Болих</button>
                  </div>
                </div>
              )}
            </div>
          ))}

          {orphanReplies.map(r => (
            <div key={r.id} style={{ background: '#111', border: '1px dashed #262626', borderRadius: '10px', padding: '10px 14px', opacity: 0.6 }}>
              <Meta p={r} course={courseTitle[r.courseId]} />
              <p style={{ fontSize: '13px', color: '#d4d4d4', margin: '4px 0', whiteSpace: 'pre-wrap' }}>{r.body}</p>
              <button type="button" style={{ ...btn(), color: TEAL }} onClick={() => void toggleDelete(r)}>Сэргээх</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Meta({ p, course, lesson }: { p: AdminPost; course?: string; lesson?: string }) {
  return (
    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', fontSize: '12px' }}>
      <b style={{ color: '#e5e5e5' }}>{p.displayName}</b>
      {p.isInstructor && <span style={{ background: TEAL, color: '#fff', borderRadius: '4px', padding: '1px 6px', fontSize: '10px', fontWeight: 700 }}>MommyOffice баг</span>}
      {!p.isInstructor && <span style={{ color: '#666' }}>{p.authorEmail}</span>}
      {course && <span style={{ color: '#888' }}>· {course}</span>}
      {p.lessonKey && <span style={{ color: '#555' }}>· {lesson || (p.lessonKey.length > 14 ? 'хичээл' : p.lessonKey)}</span>}
      <span style={{ color: '#555' }}>· {fmt(p.createdAt)}</span>
      {p.status === 'deleted' && <span style={{ color: '#f87171' }}>· устгасан ({p.deletedBy})</span>}
    </div>
  );
}

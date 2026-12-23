'use client';
/**
 * CourseLearnTabs — tab strip + panels shown under the lesson nav bar on /learn.
 *
 *   Desktop : [Хичээлийн тайлбар | Асуулт & Хариулт | Гарын авлага]
 *   Mobile  : [Агуулга | Асуулт | Гарын авлага]  (segmented control under the video)
 *
 * The whole strip stays hidden unless the course has Q&A enabled or at least one
 * handout, so courses without these features look exactly as before (fail closed:
 * any API error => the tab simply does not appear).
 *
 * Non-regression: new component. The existing curriculum sidebar, progress,
 * video player and lesson nav in CoursePlayer are untouched; this only renders
 * extra UI and reports tab clicks back via props.
 *
 * All user text is rendered as React text nodes (never HTML).
 */
import { useCallback, useEffect, useState } from 'react';

export type LearnTab = 'overview' | 'notes' | 'qa' | 'handouts';

interface Props {
  slug: string;
  lessonKey: string;
  lessonTitle: string;
  sectionTitle: string;
  lessonPosition: string;           // e.g. "3 / 16"
  instructorName: string;
  activeTab: LearnTab;
  curriculumOpen: boolean;          // mobile: curriculum drawer state
  onSelectTab: (t: LearnTab) => void;
  onToggleCurriculum: () => void;
}

interface Post {
  id: string; parentId: string | null; lessonKey: string | null;
  displayName: string; body: string; isInstructor: boolean;
  createdAt: string; mine: boolean;
}
interface Handout { id: string; title: string; kind: 'file' | 'link'; fileName: string | null; fileSize: number | null }

const TEAL = '#00B5AD';

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function fmtBytes(b: number | null): string {
  if (!b) return '';
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

export function CourseLearnTabs({
  slug, lessonKey, lessonTitle, sectionTitle, lessonPosition, instructorName,
  activeTab, curriculumOpen, onSelectTab, onToggleCurriculum,
}: Props) {
  const [qaMode, setQaMode] = useState<'off' | 'open' | 'locked'>('off');
  const [handouts, setHandouts] = useState<Handout[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [overviewOn, setOverviewOn] = useState(true);   // teacher switch; default on

  // One-time capability probe. Any failure => features stay hidden.
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/courses/${encodeURIComponent(slug)}/features`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: { overview?: boolean }) => { if (!cancelled && d.overview === false) setOverviewOn(false); })
      .catch(() => { /* keep default (on) */ });
    fetch(`/api/courses/${encodeURIComponent(slug)}/notes`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: { notes?: Record<string, string> }) => { if (!cancelled && d.notes && typeof d.notes === 'object') setNotes(d.notes); })
      .catch(() => { /* no notes */ });
    fetch(`/api/courses/${encodeURIComponent(slug)}/discussion?meta=1`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: { mode?: string }) => {
        if (!cancelled && (d.mode === 'open' || d.mode === 'locked')) setQaMode(d.mode);
      })
      .catch(() => { /* stay off */ });
    fetch(`/api/courses/${encodeURIComponent(slug)}/handouts`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: { handouts?: Handout[] }) => { if (!cancelled) setHandouts(Array.isArray(d.handouts) ? d.handouts : []); })
      .catch(() => { /* stay empty */ });
    return () => { cancelled = true; };
  }, [slug]);

  const hasQa = qaMode !== 'off';
  const hasHandouts = handouts.length > 0;
  const lessonNote = notes[lessonKey] || '';
  const hasNote = lessonNote.length > 0;
  if (!hasQa && !hasHandouts && Object.keys(notes).length === 0) return null;

  // If the active tab is no longer available, fall back to overview (or, if the teacher switched
  // overview off, to the first tab that exists).
  const available: LearnTab[] = [
    ...(overviewOn ? ['overview' as LearnTab] : []),
    ...(hasNote ? ['notes' as LearnTab] : []),
    ...(hasQa ? ['qa' as LearnTab] : []),
    ...(hasHandouts ? ['handouts' as LearnTab] : []),
  ];
  const effective: LearnTab = available.includes(activeTab) ? activeTab : (available[0] ?? 'overview');
  if (available.length === 0) return null;

  const tabBtn = (id: LearnTab | 'content', label: string, active: boolean, className: string, onClick: () => void, short?: string) => (
    <button
      key={id}
      type="button"
      role="tab"
      aria-selected={active}
      className={`mo-tab ${className}`}
      onClick={onClick}
      style={{
        flex: '0 0 auto', padding: '12px 16px', background: 'none', border: 'none', cursor: 'pointer',
        fontSize: '13px', fontWeight: active ? 700 : 500, whiteSpace: 'nowrap',
        color: active ? TEAL : '#888',
        borderBottom: active ? `2px solid ${TEAL}` : '2px solid transparent',
      }}
    >
      {short ? (<><span className="mo-lbl-full">{label}</span><span className="mo-lbl-short">{short}</span></>) : label}
    </button>
  );

  return (
    <div className="mo-learn-tabs" style={{ borderBottom: '1px solid #1f1f1f' }}>
      <div role="tablist" className="mo-tabstrip" style={{
        display: 'flex', gap: '4px', padding: '0 12px', borderBottom: '1px solid #1f1f1f',
        overflowX: 'auto',
      }}>
        {tabBtn('content', 'Агуулга', curriculumOpen, 'mo-tab--mobile-only', onToggleCurriculum)}
        {overviewOn && tabBtn('overview', 'Хичээлийн тайлбар', effective === 'overview' && !curriculumOpen, 'mo-tab--desktop-only', () => onSelectTab('overview'))}
        {hasNote && tabBtn('notes', 'Тэмдэглэл', effective === 'notes' && !curriculumOpen, '', () => onSelectTab('notes'))}
        {hasQa && tabBtn('qa', 'Асуулт & Хариулт', effective === 'qa' && !curriculumOpen, '', () => onSelectTab('qa'), 'Асуулт')}
        {hasHandouts && tabBtn('handouts', 'Гарын авлага', effective === 'handouts' && !curriculumOpen, '', () => onSelectTab('handouts'))}
      </div>

      {/* Panels (hidden on mobile while the curriculum drawer is open) */}
      {!curriculumOpen && (
        <div className={effective === 'overview' ? 'mo-panels mo-panels--overview' : 'mo-panels'} style={{ padding: '16px 20px 24px' }}>
          {effective === 'overview' && overviewOn && (
            <div className="mo-panel-overview">
              {/* Title + section are already shown in the lesson bar above, so only add what is new here */}
              <p style={{ fontSize: '13px', color: '#9a9a9a', margin: 0 }}>
                Хичээл {lessonPosition}{instructorName ? ` · Багш: ${instructorName}` : ''}
              </p>
            </div>
          )}
          {effective === 'notes' && hasNote && (
            <div>
              <p style={{ fontSize: '13px', fontWeight: 700, color: '#e5e5e5', margin: '0 0 10px' }}>
                Багшийн тэмдэглэл{instructorName ? ` · ${instructorName}` : ''}
              </p>
              <div style={{ background: '#161616', border: '1px solid #262626', borderRadius: '10px', padding: '14px 16px', fontSize: '14px', color: '#d4d4d4', whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: 1.65 }}>
                {lessonNote}
              </div>
            </div>
          )}
          {effective === 'qa' && hasQa && (
            <DiscussionPanel slug={slug} mode={qaMode} lessonKey={lessonKey} lessonTitle={lessonTitle} />
          )}
          {effective === 'handouts' && hasHandouts && (
            <HandoutsPanel slug={slug} handouts={handouts} />
          )}
        </div>
      )}

      <style>{`
        .mo-tabstrip::-webkit-scrollbar { display: none; }
        .mo-lbl-short { display: none; }
        @media (max-width: 768px) and (orientation: portrait) {
          .mo-tabstrip { padding: 0 4px !important; gap: 0 !important; }
          .mo-tab { padding: 12px 9px !important; font-size: 12px !important; }
          .mo-panels--overview { display: none !important; }
          /* Form: button first (full width, one line, 44px touch target), hint underneath */
          .mo-qa-actions { flex-direction: column-reverse !important; align-items: stretch !important; gap: 8px !important; }
          .mo-qa-submit { width: 100% !important; height: 44px; font-size: 14px !important; padding: 0 16px !important; }
          .mo-qa-hint { text-align: center; }
          .mo-lbl-full { display: none; }
          .mo-lbl-short { display: inline; }
        }
        @media (min-width: 769px) { .mo-tab--mobile-only { display: none !important; } }
        @media (max-width: 768px) and (orientation: portrait) {
          .mo-tab--desktop-only { display: none !important; }
          .mo-panel-overview { display: none !important; }
        }
        @media (max-width: 926px) and (orientation: landscape) {
          .mo-tab--mobile-only { display: none !important; }
        }
      `}</style>
    </div>
  );
}

// ── Гарын авлага ───────────────────────────────────────────────────────────────
function HandoutsPanel({ slug, handouts }: { slug: string; handouts: Handout[] }) {
  return (
    <div>
      <p style={{ fontSize: '13px', fontWeight: 700, color: '#e5e5e5', margin: '0 0 12px' }}>Хичээлийн гарын авлага</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {handouts.map(h => (
          <a
            key={h.id}
            href={`/api/courses/${encodeURIComponent(slug)}/handouts/${h.id}`}
            {...(h.kind === 'link' ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            style={{
              display: 'flex', alignItems: 'center', gap: '12px', textDecoration: 'none',
              background: '#161616', border: '1px solid #262626', borderRadius: '10px', padding: '12px 14px',
            }}
          >
            <span style={{ fontSize: '22px' }}>{h.kind === 'link' ? '🔗' : '📄'}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: '13px', fontWeight: 600, color: '#e5e5e5', overflow: 'hidden', textOverflow: 'ellipsis' }}>{h.title}</span>
              {h.kind === 'file' && h.fileSize ? (
                <span style={{ display: 'block', fontSize: '11px', color: '#666', marginTop: '2px' }}>{fmtBytes(h.fileSize)}</span>
              ) : null}
            </span>
            <span style={{ fontSize: '12px', fontWeight: 700, color: TEAL, flexShrink: 0 }}>
              {h.kind === 'link' ? 'Нээх ↗' : 'Татах ↓'}
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}

// ── Асуулт & Хариулт ────────────────────────────────────────────────────────────
function DiscussionPanel({ slug, mode, lessonKey, lessonTitle }: {
  slug: string; mode: 'open' | 'locked'; lessonKey: string; lessonTitle: string;
}) {
  const base = `/api/courses/${encodeURIComponent(slug)}/discussion`;
  const [scope, setScope] = useState<'lesson' | 'all'>('lesson');
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [posting, setPosting] = useState(false);
  const [formError, setFormError] = useState('');
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');

  useEffect(() => {
    try { setName(localStorage.getItem('mo_display_name') || ''); } catch { /* ignore */ }
  }, []);

  const load = useCallback(async (append: boolean, cur: string | null) => {
    setLoading(true);
    setLoadError(false);
    try {
      const qs = new URLSearchParams();
      if (scope === 'lesson') qs.set('lesson', lessonKey);
      if (append && cur) qs.set('cursor', cur);
      const r = await fetch(`${base}?${qs.toString()}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(String(r.status));
      const d = await r.json() as { posts: Post[]; hasMore: boolean; nextCursor?: string | null };
      setPosts(prev => (append ? [...prev, ...d.posts] : d.posts));
      setHasMore(Boolean(d.hasMore));
      setCursor(d.nextCursor ?? null);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [base, scope, lessonKey]);

  useEffect(() => { void load(false, null); }, [load]);

  // Pick up instructor replies when the student returns to this browser tab
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible') void load(false, null); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [load]);

  async function submit(parentId: string | null, body: string) {
    setFormError('');
    const n = name.trim();
    if (n.length < 2) { setFormError('Нэрээ оруулна уу (2–40 тэмдэгт)'); return false; }
    if (!body.trim()) { setFormError('Агуулга хоосон байна'); return false; }
    setPosting(true);
    try {
      const r = await fetch(base, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body, displayName: n, lessonKey, parentId }),
      });
      const d = await r.json().catch(() => ({})) as { post?: Post; error?: string };
      if (!r.ok || !d.post) { setFormError(d.error || 'Алдаа гарлаа'); return false; }
      try { localStorage.setItem('mo_display_name', n); } catch { /* ignore */ }
      // Reload so ordering / scope filters stay consistent
      await load(false, null);
      return true;
    } catch {
      setFormError('Сүлжээний алдаа');
      return false;
    } finally {
      setPosting(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm('Энэ бичлэгийг устгах уу?')) return;
    const r = await fetch(`${base}?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (r.ok) setPosts(prev => prev.filter(p => p.id !== id && p.parentId !== id));
  }

  const threads = posts.filter(p => !p.parentId);
  const repliesOf = (id: string) => posts.filter(p => p.parentId === id);

  const chip = (active: boolean): React.CSSProperties => ({
    padding: '6px 12px', borderRadius: '999px', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
    background: active ? 'rgba(0,181,173,0.15)' : 'transparent',
    border: `1px solid ${active ? TEAL : '#333'}`, color: active ? TEAL : '#999',
  });
  const input: React.CSSProperties = {
    width: '100%', boxSizing: 'border-box', background: '#161616', border: '1px solid #2a2a2a',
    borderRadius: '8px', color: '#e5e5e5', padding: '10px 12px', fontSize: '13px', fontFamily: 'inherit',
  };

  return (
    <div>
      <div style={{ display: 'flex', gap: '8px', marginBottom: '14px', flexWrap: 'wrap' }}>
        <button type="button" style={chip(scope === 'lesson')} onClick={() => setScope('lesson')}>Энэ хичээл</button>
        <button type="button" style={chip(scope === 'all')} onClick={() => setScope('all')}>Бүх хичээл</button>
        <button type="button" style={chip(false)} onClick={() => void load(false, null)} aria-label="Шинэчлэх">↻ Шинэчлэх</button>
      </div>

      {mode === 'open' ? (
        <div style={{ marginBottom: '18px' }}>
          <input
            value={name} onChange={e => setName(e.target.value)} maxLength={40}
            placeholder="Таны нэр (бусдад харагдана)" aria-label="Нэр" style={{ ...input, marginBottom: '8px' }}
          />
          <textarea
            value={text} onChange={e => setText(e.target.value)} maxLength={1500} rows={3}
            placeholder={`"${lessonTitle}" хичээлийн талаар асуух зүйлээ бичнэ үү...`}
            aria-label="Асуулт" style={{ ...input, resize: 'vertical' }}
          />
          <div className="mo-qa-actions" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px', gap: '10px' }}>
            <span className="mo-qa-hint" style={{ fontSize: '11px', color: '#666' }}>
              Холбоос (линк) оруулахыг зөвшөөрөхгүй · {text.length}/1500
            </span>
            <button
              type="button" disabled={posting} className="mo-qa-submit"
              onClick={async () => { if (await submit(null, text)) setText(''); }}
              style={{
                padding: '8px 18px', borderRadius: '8px', border: 'none', fontSize: '13px', fontWeight: 700,
                whiteSpace: 'nowrap', flexShrink: 0,
                background: TEAL, color: '#fff', cursor: posting ? 'wait' : 'pointer', opacity: posting ? 0.7 : 1,
              }}
            >
              {posting ? 'Илгээж байна...' : 'Асуулт илгээх'}
            </button>
          </div>
          {formError && !replyTo && <p style={{ color: '#f87171', fontSize: '12px', margin: '8px 0 0' }}>{formError}</p>}
        </div>
      ) : (
        <p style={{ fontSize: '12px', color: '#888', background: '#161616', border: '1px solid #262626', borderRadius: '8px', padding: '10px 12px', margin: '0 0 16px' }}>
          Одоогоор шинэ асуулт нэмэх боломжгүй байна. Өмнөх асуулт, хариултыг харах боломжтой.
        </p>
      )}

      {loading && threads.length === 0 && <p style={{ color: '#666', fontSize: '13px' }}>Ачааллаж байна...</p>}
      {loadError && <p style={{ color: '#f87171', fontSize: '13px' }}>Ачаалж чадсангүй. Дахин оролдоно уу.</p>}
      {!loading && !loadError && threads.length === 0 && (
        <p style={{ color: '#666', fontSize: '13px' }}>Одоогоор асуулт алга. Эхний асуултаа асуугаарай!</p>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        {threads.map(t => (
          <div key={t.id} style={{ background: '#161616', border: '1px solid #262626', borderRadius: '10px', padding: '12px 14px' }}>
            <PostHeader p={t} />
            <p style={{ fontSize: '13px', color: '#d4d4d4', margin: '6px 0 8px', whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: 1.55 }}>{t.body}</p>
            <div style={{ display: 'flex', gap: '14px' }}>
              {mode === 'open' && (
                <button type="button" onClick={() => { setReplyTo(replyTo === t.id ? null : t.id); setReplyText(''); setFormError(''); }}
                  style={{ background: 'none', border: 'none', color: TEAL, fontSize: '12px', fontWeight: 600, cursor: 'pointer', padding: 0 }}>
                  Хариулах
                </button>
              )}
              {t.mine && (
                <button type="button" onClick={() => void remove(t.id)}
                  style={{ background: 'none', border: 'none', color: '#777', fontSize: '12px', cursor: 'pointer', padding: 0 }}>
                  Устгах
                </button>
              )}
            </div>

            {repliesOf(t.id).length > 0 && (
              <div style={{ marginTop: '10px', paddingLeft: '12px', borderLeft: '2px solid #262626', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {repliesOf(t.id).map(r => (
                  <div key={r.id}>
                    <PostHeader p={r} />
                    <p style={{ fontSize: '13px', color: '#d4d4d4', margin: '4px 0 4px', whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: 1.55 }}>{r.body}</p>
                    {r.mine && (
                      <button type="button" onClick={() => void remove(r.id)}
                        style={{ background: 'none', border: 'none', color: '#777', fontSize: '12px', cursor: 'pointer', padding: 0 }}>
                        Устгах
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {replyTo === t.id && mode === 'open' && (
              <div style={{ marginTop: '10px' }}>
                <textarea value={replyText} onChange={e => setReplyText(e.target.value)} maxLength={1500} rows={2}
                  placeholder="Хариултаа бичнэ үү..." aria-label="Хариулт" style={{ ...input, resize: 'vertical' }} />
                {formError && <p style={{ color: '#f87171', fontSize: '12px', margin: '6px 0 0' }}>{formError}</p>}
                <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
                  <button type="button" disabled={posting}
                    onClick={async () => { if (await submit(t.id, replyText)) { setReplyTo(null); setReplyText(''); } }}
                    style={{ padding: '6px 14px', borderRadius: '6px', border: 'none', background: TEAL, color: '#fff', fontSize: '12px', fontWeight: 700, cursor: 'pointer' }}>
                    Хариулах
                  </button>
                  <button type="button" onClick={() => setReplyTo(null)}
                    style={{ padding: '6px 14px', borderRadius: '6px', border: '1px solid #333', background: 'none', color: '#999', fontSize: '12px', cursor: 'pointer' }}>
                    Болих
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {hasMore && (
        <button type="button" disabled={loading} onClick={() => void load(true, cursor)}
          style={{ marginTop: '14px', width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #333', background: 'none', color: '#aaa', fontSize: '13px', cursor: 'pointer' }}>
          {loading ? 'Ачааллаж байна...' : 'Илүү харах'}
        </button>
      )}
    </div>
  );
}

function PostHeader({ p }: { p: Post }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
      <span style={{ fontSize: '13px', fontWeight: 700, color: '#e5e5e5' }}>{p.displayName}</span>
      {p.isInstructor && (
        <span style={{ fontSize: '10px', fontWeight: 700, color: '#fff', background: TEAL, borderRadius: '4px', padding: '2px 6px' }}>
          MommyOffice баг
        </span>
      )}
      <span style={{ fontSize: '11px', color: '#666' }}>{fmtDate(p.createdAt)}</span>
    </div>
  );
}

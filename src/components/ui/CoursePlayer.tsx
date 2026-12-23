'use client';
/**
 * PRE-CHANGE FEATURE INVENTORY (MASTER_POLICY §11 Rule 1) — S66, 2026-12-22.
 * Every item below MUST remain present and unchanged in behaviour:
 *   1. Sticky top bar: ← Буцах link, course title, "☰ Агуулга" mobile toggle, progress bar + counter
 *   2. Video area: YouTube iframe | Cloudflare Stream iframe via /api/stream/token | loading | error | "coming soon" states
 *   3. Lesson nav bar: section label, lesson title, instructor link, ← Өмнөх / Дараагийнх → / ✓ Дуусгах
 *   4. Completion banner at 100%
 *   5. Curriculum sidebar: collapsible sections, per-lesson checkbox, active highlight, ▶ Видео tag
 *   6. localStorage progress (mo_progress_<slug>)
 *   7. Responsive CSS: portrait mobile drawer, landscape Netflix layout
 * S66 ADDITION ONLY: <CourseLearnTabs/> (Q&A + Гарын авлага) rendered between (3) and (4).
 */
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { CourseLearnTabs, type LearnTab } from '@/components/ui/CourseLearnTabs';

interface OutlineLesson {
  title: string;
  stream_id?: string;
  youtube_id?: string;
}

interface Section {
  section: string;
  lessons: OutlineLesson[];
}

interface FlatLesson {
  title: string;
  stream_id?: string;
  youtube_id?: string;
  sectionIndex: number;
  lessonIndex: number;
  globalIndex: number;
}

interface CoursePlayerProps {
  locale: string;
  slug: string;
  title: string;
  courseStreamId: string; // fallback: course-level CF stream ID
  sections: Section[];
  instructorName: string;
  instructorSlug: string;
}

function buildLessons(sections: Section[]): FlatLesson[] {
  const all: FlatLesson[] = [];
  let g = 0;
  sections.forEach((sec, si) => {
    (sec.lessons || []).forEach((l, li) => {
      all.push({ title: l.title || '', stream_id: l.stream_id, youtube_id: l.youtube_id, sectionIndex: si, lessonIndex: li, globalIndex: g++ });
    });
  });
  return all;
}

function storageKey(slug: string) { return `mo_progress_${slug}`; }

function loadCompleted(slug: string): Set<number> {
  try {
    const raw = localStorage.getItem(storageKey(slug));
    if (!raw) return new Set();
    return new Set(JSON.parse(raw) as number[]);
  } catch { return new Set(); }
}

function saveCompleted(slug: string, set: Set<number>) {
  try { localStorage.setItem(storageKey(slug), JSON.stringify([...set])); } catch { /* ignore */ }
}

export function CoursePlayer({
  locale, slug, title, courseStreamId, sections, instructorName, instructorSlug,
}: CoursePlayerProps) {
  const allLessons = buildLessons(sections);
  const total = allLessons.length;

  const [completed, setCompleted] = useState<Set<number>>(new Set());
  const [openSections, setOpenSections] = useState<Set<number>>(new Set(sections.map((_, i) => i)));
  const [activeLessonIdx, setActiveLessonIdx] = useState(0);
  const [streamSrc, setStreamSrc] = useState<string | null>(null);
  const [streamLoading, setStreamLoading] = useState(false);
  const [curriculumOpen, setCurriculumOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<LearnTab>('overview'); // S66: Q&A / Гарын авлага tabs

  // Derive active lesson + video IDs early so hooks can reference them
  const activeLesson = allLessons[activeLessonIdx];
  const currentYoutubeId = activeLesson?.youtube_id || '';
  const currentStreamId = (!currentYoutubeId && (activeLesson?.stream_id || courseStreamId)) || '';

  useEffect(() => { setCompleted(loadCompleted(slug)); }, [slug]);

  // Fetch signed Cloudflare Stream token whenever the lesson changes
  useEffect(() => {
    if (!currentStreamId) { setStreamSrc(null); return; }
    let cancelled = false;
    setStreamLoading(true);
    setStreamSrc(null);
    fetch(`/api/stream/token?videoId=${encodeURIComponent(currentStreamId)}`)
      .then(r => r.ok ? r.json() : Promise.reject(r.status))
      .then((data: { iframeUrl?: string }) => {
        if (!cancelled) {
          setStreamSrc(data.iframeUrl ?? null);
          setStreamLoading(false);
        }
      })
      .catch(() => { if (!cancelled) { setStreamSrc(null); setStreamLoading(false); } });
    return () => { cancelled = true; };
  }, [currentStreamId]);

  function toggleLesson(globalIdx: number) {
    setCompleted(prev => {
      const next = new Set(prev);
      if (next.has(globalIdx)) next.delete(globalIdx);
      else next.add(globalIdx);
      saveCompleted(slug, next);
      return next;
    });
  }

  function toggleSection(i: number) {
    setOpenSections(prev => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  }

  function markAndNext() {
    if (!completed.has(activeLessonIdx)) toggleLesson(activeLessonIdx);
    if (activeLessonIdx < total - 1) setActiveLessonIdx(activeLessonIdx + 1);
  }

  const doneCount = completed.size;
  const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;

  return (
    <div style={{ minHeight: '100vh', background: '#111' }}>

      {/* Top bar */}
      <div style={{
        position: 'sticky', top: 0, zIndex: 50,
        background: 'rgba(15,15,15,0.97)',
        borderBottom: '1px solid #1f1f1f',
        padding: '0 1.5rem',
        display: 'flex', alignItems: 'center',
        justifyContent: 'space-between',
        height: '52px', gap: '1rem',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
          <Link href={`/${locale}/courses/${slug}`}
            style={{ color: '#666', textDecoration: 'none', fontSize: '13px', flexShrink: 0 }}>
            ← Буцах
          </Link>
          <span style={{ color: '#333' }}>|</span>
          <span style={{
            fontSize: '14px', fontWeight: 600, color: '#e5e5e5',
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>{title}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
          <button
            className="mo-curriculum-toggle"
            onClick={() => setCurriculumOpen(o => !o)}
            aria-label="Сургалтын агуулга"
            style={{
              display: 'none', alignItems: 'center', gap: '5px',
              background: curriculumOpen ? 'rgba(0,181,173,0.15)' : 'transparent',
              border: '1px solid #333', color: curriculumOpen ? '#00B5AD' : '#aaa',
              borderRadius: '6px', padding: '5px 10px', cursor: 'pointer',
              fontSize: '12px', fontWeight: 600,
            }}
          >
            {curriculumOpen ? '✕' : '☰'} Агуулга
          </button>
          <div className="mo-progress-wrap" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '120px', height: '4px', background: '#2a2a2a', borderRadius: '2px', overflow: 'hidden' }}>
              <div style={{ width: `${pct}%`, height: '100%', background: '#00B5AD', transition: 'width 0.3s' }} />
            </div>
            <span style={{ fontSize: '12px', color: '#888', whiteSpace: 'nowrap' }}>
              {doneCount}/{total} ({pct}%)
            </span>
          </div>
        </div>
      </div>

      {/* Main layout */}
      <div className="mo-player-wrap" style={{ display: 'flex', height: 'calc(100vh - 52px)' }}>

        {/* Video + controls */}
        <div className="mo-player-video" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'auto' }}>

          {/* Video */}
          <div style={{ position: 'relative', width: '100%', background: '#000', aspectRatio: '16 / 9' }}>
            {currentYoutubeId ? (
              <iframe
                key={currentYoutubeId}
                src={`https://www.youtube.com/embed/${currentYoutubeId}?rel=0&modestbranding=1`}
                title={activeLesson?.title || title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 'none' }}
              />
            ) : currentStreamId ? (
              streamLoading ? (
                <div style={{
                  position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: '#0a0a0a',
                }}>
                  <span style={{ color: '#555', fontSize: '14px' }}>Видео ачааллаж байна...</span>
                </div>
              ) : streamSrc ? (
                <iframe
                  key={currentStreamId}
                  src={`${streamSrc}?controls=true&preload=metadata`}
                  title={activeLesson?.title || title}
                  allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  referrerPolicy="no-referrer"
                  style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 'none' }}
                />
              ) : (
                <div style={{
                  position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
                  display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                  background: '#0a0a0a',
                }}>
                  <span style={{ fontSize: '32px', marginBottom: '12px' }}>⚠️</span>
                  <p style={{ color: '#555', fontSize: '14px', margin: 0 }}>Видео ачаалах боломжгүй байна</p>
                </div>
              )
            ) : (
              <div style={{
                position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                background: '#0a0a0a',
              }}>
                <span style={{ fontSize: '48px', marginBottom: '16px' }}>🎬</span>
                <p style={{ color: '#555', fontSize: '15px', fontWeight: 600, margin: 0 }}>
                  Видео удахгүй нэмэгдэх болно
                </p>
              </div>
            )}
          </div>

          {/* Lesson nav bar */}
          <div style={{
            padding: '16px 24px',
            borderBottom: '1px solid #1f1f1f',
            display: 'flex', alignItems: 'flex-start',
            justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap',
          }}>
            <div style={{ minWidth: 0 }}>
              {activeLesson && (
                <>
                  <p style={{ fontSize: '11px', color: '#666', margin: '0 0 4px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    {sections[activeLesson.sectionIndex]?.section}
                  </p>
                  <h2 style={{ fontSize: '16px', fontWeight: 700, color: '#e5e5e5', margin: 0 }}>
                    {activeLesson.title}
                  </h2>
                </>
              )}
              {instructorName && (
                <div style={{ marginTop: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '13px', color: '#666' }}>Багш:</span>
                  <Link href={`/${locale}/instructors/${instructorSlug}`}
                    style={{ fontSize: '13px', color: '#00B5AD', textDecoration: 'none', fontWeight: 600 }}>
                    {instructorName}
                  </Link>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', gap: '8px', flexShrink: 0 }}>
              <button
                onClick={() => setActiveLessonIdx(i => Math.max(0, i - 1))}
                disabled={activeLessonIdx === 0}
                style={{
                  padding: '8px 16px', borderRadius: '6px', fontSize: '13px', fontWeight: 600,
                  background: 'none', border: '1px solid #333', color: activeLessonIdx === 0 ? '#444' : '#aaa',
                  cursor: activeLessonIdx === 0 ? 'not-allowed' : 'pointer',
                }}
              >
                ← Өмнөх
              </button>
              <button
                onClick={markAndNext}
                style={{
                  padding: '8px 16px', borderRadius: '6px', fontSize: '13px', fontWeight: 700,
                  background: '#00B5AD', border: 'none', color: '#fff', cursor: 'pointer',
                }}
              >
                {activeLessonIdx === total - 1 ? '✓ Дуусгах' : 'Дараагийнх →'}
              </button>
            </div>
          </div>

          {/* S66: Q&A + Гарын авлага tabs (renders nothing unless enabled for this course) */}
          <CourseLearnTabs
            slug={slug}
            lessonKey={activeLesson ? (activeLesson.stream_id || activeLesson.youtube_id || `idx-${activeLesson.globalIndex}`) : 'idx-0'}
            lessonTitle={activeLesson?.title || title}
            sectionTitle={activeLesson ? (sections[activeLesson.sectionIndex]?.section || '') : ''}
            lessonPosition={total > 0 ? `${activeLessonIdx + 1} / ${total}` : ''}
            instructorName={instructorName}
            activeTab={activeTab}
            curriculumOpen={curriculumOpen}
            onSelectTab={(t) => { setActiveTab(t); setCurriculumOpen(false); }}
            onToggleCurriculum={() => setCurriculumOpen(o => !o)}
          />

          {/* Completion */}
          {pct === 100 && (
            <div style={{
              margin: '20px 24px',
              background: 'linear-gradient(135deg, #00B5AD22, #00B5AD11)',
              border: '1px solid rgba(0,181,173,0.4)',
              borderRadius: '12px', padding: '20px 24px',
              display: 'flex', alignItems: 'center', gap: '16px',
            }}>
              <span style={{ fontSize: '36px' }}>🎓</span>
              <div>
                <p style={{ fontSize: '16px', fontWeight: 700, color: '#00B5AD', margin: '0 0 4px' }}>
                  Баяр хүргэе! Та сургалтыг амжилттай дүүргэлээ.
                </p>
                <p style={{ fontSize: '13px', color: '#888', margin: 0 }}>
                  Гэрчилгээ удахгүй нэмэгдэх болно.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Curriculum sidebar */}
        <div className={`mo-curriculum${curriculumOpen ? ' mo-curriculum--open' : ''}`} style={{
          width: '340px', flexShrink: 0,
          borderLeft: '1px solid #1f1f1f',
          background: '#111', overflowY: 'auto',
          display: 'flex', flexDirection: 'column',
        }}>
          <div style={{
            padding: '14px 16px', borderBottom: '1px solid #1f1f1f',
            position: 'sticky', top: 0, background: '#111', zIndex: 2,
          }}>
            <p style={{ fontSize: '13px', fontWeight: 700, color: '#e5e5e5', margin: 0 }}>
              Сургалтын агуулга
            </p>
          </div>

          {sections.length === 0 ? (
            <div style={{ padding: '32px 16px', textAlign: 'center', color: '#555', fontSize: '13px' }}>
              Хичээл удахгүй нэмэгдэх болно
            </div>
          ) : sections.map((sec, si) => {
            const isOpen = openSections.has(si);
            const secLessons = allLessons.filter(l => l.sectionIndex === si);
            const secDone = secLessons.filter(l => completed.has(l.globalIndex)).length;
            return (
              <div key={si} style={{ borderBottom: '1px solid #1a1a1a' }}>
                <button
                  onClick={() => toggleSection(si)}
                  style={{
                    width: '100%', textAlign: 'left', padding: '12px 16px',
                    background: '#161616', border: 'none', cursor: 'pointer',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <p style={{ fontSize: '12px', fontWeight: 700, color: '#ccc', margin: '0 0 2px', lineHeight: 1.3 }}>
                      {sec.section}
                    </p>
                    <p style={{ fontSize: '11px', color: '#555', margin: 0 }}>
                      {secDone}/{secLessons.length} дүүргэсэн
                    </p>
                  </div>
                  <span style={{
                    fontSize: '10px', color: '#555', flexShrink: 0,
                    transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                    transition: 'transform 0.2s', display: 'inline-block',
                  }}>▼</span>
                </button>

                {isOpen && secLessons.map(lesson => {
                  const isActive = lesson.globalIndex === activeLessonIdx;
                  const isDone = completed.has(lesson.globalIndex);
                  const hasVideo = Boolean(lesson.stream_id);
                  return (
                    <button
                      key={lesson.globalIndex}
                      onClick={() => setActiveLessonIdx(lesson.globalIndex)}
                      style={{
                        width: '100%', textAlign: 'left',
                        padding: '10px 16px 10px 20px',
                        background: isActive ? 'rgba(0,181,173,0.08)' : 'transparent',
                        border: 'none', cursor: 'pointer',
                        borderLeft: isActive ? '3px solid #00B5AD' : '3px solid transparent',
                        display: 'flex', alignItems: 'flex-start', gap: '10px',
                      }}
                    >
                      <span
                        onClick={e => { e.stopPropagation(); toggleLesson(lesson.globalIndex); }}
                        style={{
                          width: '16px', height: '16px', borderRadius: '3px', flexShrink: 0, marginTop: '1px',
                          border: isDone ? 'none' : '1.5px solid #444',
                          background: isDone ? '#00B5AD' : 'transparent',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          cursor: 'pointer', transition: 'background 0.15s',
                        }}
                      >
                        {isDone && (
                          <svg width="10" height="8" viewBox="0 0 10 8" fill="none">
                            <path d="M1 4l2.5 2.5L9 1" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                          </svg>
                        )}
                      </span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <span style={{
                          fontSize: '12px', display: 'block',
                          color: isActive ? '#00B5AD' : isDone ? '#666' : '#aaa',
                          lineHeight: 1.4, fontWeight: isActive ? 600 : 400,
                        }}>
                          {lesson.title}
                        </span>
                        {hasVideo && (
                          <span style={{ fontSize: '10px', color: '#444', marginTop: '2px', display: 'block' }}>
                            ▶ Видео
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Responsive styles ── */}
      <style>{`
        /* ─── Portrait mobile ─── */
        @media (max-width: 768px) and (orientation: portrait) {
          .mo-player-wrap {
            flex-direction: column !important;
            height: auto !important;
            min-height: calc(100vh - 52px);
          }
          .mo-player-video {
            flex: none !important;
            width: 100% !important;
            overflow: visible !important;
          }
          /* S66: keep the video pinned under the 52px top bar while Q&A / notes / handouts scroll (Udemy/YouTube mobile pattern) */
          /* <main> in the locale layout has overflow-x:hidden, which turns it into a scroll container and
             disables sticky. 'clip' still blocks horizontal overflow but does not create a scroll container.
             Scoped with :has() to the learn page only. */
          main:has(.mo-player-wrap) { overflow-x: clip !important; }
          .mo-player-video > div:first-child {
            position: sticky !important;
            top: 52px;
            z-index: 40;
          }
          .mo-curriculum {
            display: none !important;
            width: 100% !important;
            border-left: none !important;
            border-top: 1px solid #1f1f1f;
            max-height: 60vh;
          }
          .mo-curriculum.mo-curriculum--open {
            display: flex !important;
          }
          .mo-curriculum-toggle {
            display: flex !important;
          }
          .mo-progress-wrap {
            display: none !important;
          }
        }

        /* ─── Landscape mobile — Netflix fullscreen style ─── */
        @media (max-width: 926px) and (orientation: landscape) {
          /* Outer page: no scroll, black background */
          body { overflow: hidden !important; }

          /* Stack: video fills viewport, episodes list below (scroll) */
          .mo-player-wrap {
            flex-direction: column !important;
            height: auto !important;
            overflow-y: auto !important;
          }

          /* Video fills full landscape viewport (16:9 ≈ viewport height on most phones) */
          .mo-player-video {
            flex: none !important;
            width: 100% !important;
            overflow: visible !important;
          }
          /* Make video aspect-ratio fill the full viewport in landscape */
          .mo-player-video > div:first-child {
            aspect-ratio: unset !important;
            height: calc(100vw * 9 / 16) !important;
            max-height: calc(100vh - 52px) !important;
          }

          /* Curriculum: shown as full-width list below video (scrollable) */
          .mo-curriculum {
            display: flex !important;
            width: 100% !important;
            border-left: none !important;
            border-top: 1px solid #1f1f1f;
            max-height: none !important;
          }

          /* Show toggle and hide progress on landscape too */
          .mo-curriculum-toggle {
            display: flex !important;
          }
          .mo-progress-wrap {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
}

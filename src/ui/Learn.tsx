// The Learn panel: guided lessons that check the student's real work, and a
// glossary of tailoring terms. It slides in from the right like a photo
// editor's Learn panel, over the cutting mat, so the student can follow a
// step and do it in the app at the same time.

import { createContext, Fragment, ReactNode, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { GLOSSARY, TOPIC_NAMES, Term, findTerm, searchGlossary, termById } from '../learn/glossary';
import { LESSONS, Lesson, LearnAction, LearnProgress, LearnState, currentStep, lessonDone, markStep, parseBody, resetLesson } from '../learn/lessons';
import type { GarmentType } from '../core/garment';
import { garmentDef } from '../core/garments';
import { Assignment, Criterion, EXERCISES, Exercise, describeCriterion, grade, suggestCriteria } from '../learn/assignments';

// ---------- glossary links anywhere in the app ----------

interface TermLinks {
  openTerm(id: string): void;
}

const TermContext = createContext<TermLinks | null>(null);
export const TermProvider = TermContext.Provider;

/** A glossary term in running text: underlined, explained on hover, opened in the glossary on click. */
export function TermLink({ id, children }: { id: string; children: ReactNode }) {
  const links = useContext(TermContext);
  const t = termById(id);
  if (!t) return <>{children}</>;
  return (
    <span
      className="term"
      role="button"
      tabIndex={-1}
      title={`${t.term}: ${t.short}${links ? '\nClick for more in the glossary.' : ''}`}
      data-term={id}
      onClick={(e) => {
        if (!links) return;
        e.preventDefault(); // inside a <label>, do not focus its input
        e.stopPropagation();
        links.openTerm(id);
      }}
    >
      {children}
    </span>
  );
}

/** A field label with the first tailoring term in it linked to the glossary. */
export function TermText({ text }: { text: string }) {
  const links = useContext(TermContext);
  const hit = useMemo(() => (links ? findTerm(text) : null), [text, links]);
  if (!hit) return <>{text}</>;
  return (
    <>
      {text.slice(0, hit.start)}
      <TermLink id={hit.id}>{text.slice(hit.start, hit.end)}</TermLink>
      {text.slice(hit.end)}
    </>
  );
}

function Body({ text }: { text: string }) {
  return (
    <>
      {parseBody(text).map((c, i) => ('term' in c ? <TermLink key={i} id={c.term}>{c.text}</TermLink> : <Fragment key={i}>{c.text}</Fragment>))}
    </>
  );
}

// ---------- the panel ----------

export type LearnTab = 'lessons' | 'practice' | 'glossary';

export interface LearnPanelProps {
  tab: LearnTab;
  onTab(t: LearnTab): void;
  /** the glossary term to show (opened from a link) */
  term: string | null;
  lessonId: string | null;
  onLesson(id: string | null): void;
  state: LearnState;
  progress: LearnProgress;
  onProgress(p: LearnProgress): void;
  onAction(a: LearnAction): void;
  /** start a practice project with this garment for a lesson that needs it */
  onPractice(g: GarmentType): void;
  dirty: boolean;
  onClose(): void;
  /** the assignment or exercise in the open project */
  assignment?: Assignment;
  /** the main garment's state, which an assignment is marked on */
  assignmentState?: LearnState;
  onStartExercise(ex: Exercise): void;
  onStudent(student: { name: string; group: string }): void;
  onHandIn(): void;
  onWorksheet(): void;
  onMakeAssignment(a: Assignment, startFrom: 'block' | 'design'): void;
  /** the student checked their work: keep the mark for their courses */
  onScored?(assignmentId: string, percent: number): void;
}

const GARMENT_WORD: Partial<Record<GarmentType, string>> = { kaftan: 'kaftan' };

const ACTION_LABEL: Record<string, string> = {
  stage: 'Show me',
  tool: 'Pick the tool',
  select: 'Show me',
  open: 'Open it',
  focus: 'Show me',
};

export function LearnPanel(props: LearnPanelProps) {
  const { tab, onTab, onClose, progress, onProgress } = props;
  // slide in under the app bar and beside the panel strip, wherever they are
  const [box, setBox] = useState<{ top: number; right: number; bottom: number }>({ top: 96, right: 0, bottom: 0 });
  useLayoutEffect(() => {
    const place = () => {
      const chrome = document.querySelector('.chrome')?.getBoundingClientRect();
      const notice = document.querySelector('.app > .notice')?.getBoundingClientRect();
      const strip = document.querySelector('.panel-strip')?.getBoundingClientRect();
      const status = document.querySelector('.statusbar')?.getBoundingClientRect();
      const onScreen = (r?: DOMRect) => !!r && r.width > 0 && r.left >= 0 && r.right <= window.innerWidth + 1;
      const top = Math.max(chrome?.bottom ?? 0, notice?.bottom ?? 0);
      // beside the panel dock when it is open, so Properties stays usable during a lesson
      const dock = document.querySelector('.dockcol')?.getBoundingClientRect();
      const edge = onScreen(dock) && dock!.left < (strip?.left ?? window.innerWidth) - 1 ? dock!.left : onScreen(strip) ? strip!.left : window.innerWidth;
      const right = window.innerWidth - edge;
      const bottom = onScreen(status) ? Math.max(0, window.innerHeight - status!.top) : 0;
      setBox((b) => (b.top === top && b.right === right && b.bottom === bottom ? b : { top, right, bottom }));
    };
    place();
    const ro = new ResizeObserver(place);
    document.querySelectorAll('.chrome, .app').forEach((el) => ro.observe(el));
    const mo = new MutationObserver(place);
    const app = document.querySelector('.app');
    if (app) mo.observe(app, { childList: true, subtree: false, attributes: true, attributeFilter: ['class'] });
    const studio = document.querySelector('.studio');
    if (studio) mo.observe(studio, { attributes: true, attributeFilter: ['class', 'style'] });
    const dockEl = document.querySelector('.dockcol');
    if (dockEl) ro.observe(dockEl);
    window.addEventListener('resize', place);
    return () => (ro.disconnect(), mo.disconnect(), window.removeEventListener('resize', place));
  }, []);
  return (
    <aside className="learn" aria-label="Learn" data-testid="learn-panel" style={{ top: box.top, right: box.right, bottom: box.bottom }}>
      <header className="learn-head">
        <div className="learn-title">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
            <path d={CAP_ICON} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <b>Learn</b>
        </div>
        <div className="seg learn-mode" role="group" aria-label="Who is using the app">
          <button className={progress.mode === 'beginner' ? 'on' : ''} aria-pressed={progress.mode === 'beginner'} onClick={() => onProgress({ ...progress, mode: 'beginner' })} title="Fewer tools, each explained as you pick it. For students and anyone learning to cut." data-testid="mode-beginner">
            Beginner
          </button>
          <button className={progress.mode === 'pro' ? 'on' : ''} aria-pressed={progress.mode === 'pro'} onClick={() => onProgress({ ...progress, mode: 'pro' })} title="Every tool, for working tailors and designers." data-testid="mode-pro">
            Pro
          </button>
        </div>
        <button className="x" onClick={onClose} aria-label="Close Learn" title="Close the Learn panel">
          ×
        </button>
      </header>
      <nav className="learn-tabs" role="tablist">
        {(
          [
            ['lessons', 'Lessons'],
            ['practice', props.assignment && !props.assignment.submittedAt ? 'Assignment •' : 'Practice'],
            ['glossary', 'Glossary'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => onTab(k)} data-testid={`learn-tab-${k}`}>
            {label}
          </button>
        ))}
      </nav>
      <div className="learn-body">{tab === 'lessons' ? <Lessons {...props} /> : tab === 'practice' ? <Practice {...props} /> : <Glossary focus={props.term} />}</div>
    </aside>
  );
}

export const CAP_ICON = 'M2.5 9L12 4.5 21.5 9 12 13.5zM6.5 11v4.5c0 1.5 2.5 3 5.5 3s5.5-1.5 5.5-3V11M21.5 9v5.5';

function Lessons(props: LearnPanelProps) {
  const { lessonId, onLesson, progress } = props;
  const lesson = lessonId ? LESSONS.find((l) => l.id === lessonId) : undefined;
  if (lesson) return <LessonView {...props} lesson={lesson} />;
  const finished = LESSONS.filter((l) => lessonDone(l, progress)).length;
  return (
    <div className="lesson-list">
      <p className="sub">
        Short lessons that you do in the app. Each step checks your work and ticks itself off. {finished > 0 && <b>{finished} of {LESSONS.length} done.</b>}
      </p>
      <ol>
        {LESSONS.map((l) => {
          const at = currentStep(l, progress);
          const done = at >= l.steps.length;
          return (
            <li key={l.id}>
              <button className={`lesson-card ${done ? 'done' : at > 0 ? 'started' : ''}`} onClick={() => onLesson(l.id)} data-testid={`lesson-${l.id}`}>
                <span className="lc-mark" aria-hidden>
                  {done ? '✓' : LESSONS.indexOf(l) + 1}
                </span>
                <span className="lc-text">
                  <b>{l.title}</b>
                  <small>{l.summary}</small>
                  <small className="lc-meta">
                    {l.level} · {l.minutes} min · {done ? 'done' : at > 0 ? `step ${at + 1} of ${l.steps.length}` : `${l.steps.length} steps`}
                  </small>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function LessonView(props: LearnPanelProps & { lesson: Lesson }) {
  const { lesson, state, progress, onProgress, onAction, onLesson, onPractice, dirty } = props;
  const at = currentStep(lesson, progress);
  const step = lesson.steps[at];
  // the state when this step began: a step asks for a change from here
  const base = useRef<{ key: string; state: LearnState } | null>(null);
  const key = `${lesson.id}:${at}`;
  if (!base.current || base.current.key !== key) base.current = { key, state };
  const passed = !!step?.check && step.check(state, base.current.state);
  const b0 = base.current.state;
  const tried = JSON.stringify([state.design, state.measurements, state.alterations, state.hiddenAlterations]) !== JSON.stringify([b0.design, b0.measurements, b0.alterations, b0.hiddenAlterations]);
  const hint = step?.check && !passed && step.hint && tried ? step.hint(state, b0) : null;
  const [justDone, setJustDone] = useState<number | null>(null);
  useEffect(() => {
    if (!passed) return;
    setJustDone(at);
    onProgress(markStep(progress, lesson.id, at));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passed, key]);
  const wrongGarment = lesson.needs && state.garment !== lesson.needs;
  const next = LESSONS[LESSONS.indexOf(lesson) + 1];
  const done = new Set(progress.done[lesson.id] ?? []);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.querySelector('.step.now')?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  return (
    <div className="lesson" ref={scroller} data-testid="lesson-view">
      <button className="back" onClick={() => onLesson(null)} data-testid="lesson-back">
        ‹ All lessons
      </button>
      <h2>{lesson.title}</h2>
      <p className="sub">
        {lesson.level} · {lesson.minutes} min · step {Math.min(at + 1, lesson.steps.length)} of {lesson.steps.length}
      </p>
      <div className="lesson-bar" aria-hidden>
        <span style={{ width: `${(100 * done.size) / lesson.steps.length}%` }} />
      </div>
      {wrongGarment && (
        <div className="learn-note" data-testid="lesson-practice">
          This lesson uses the lines of a {GARMENT_WORD[lesson.needs!] ?? lesson.needs}. You are working on something else now.
          <button className="wide" onClick={() => onPractice(lesson.needs!)} data-testid="lesson-practice-open">
            {dirty ? `Open a practice ${GARMENT_WORD[lesson.needs!]} (asks to save your changes first)` : `Open a practice ${GARMENT_WORD[lesson.needs!]}`}
          </button>
        </div>
      )}
      <ol className="steps">
        {lesson.steps.map((s, i) => {
          const isNow = i === at;
          const isDone = done.has(i);
          return (
            <li key={i} className={`step ${isNow ? 'now' : ''} ${isDone ? 'done' : ''}`} data-testid={`step-${i}`}>
              <div className="step-head">
                <span className="step-mark" aria-hidden>
                  {isDone ? '✓' : i + 1}
                </span>
                <b>{s.title}</b>
                {isDone && justDone === i && <span className="well-done">Done</span>}
              </div>
              {isNow && (
                <div className="step-body">
                  <p>
                    <Body text={s.body} />
                  </p>
                  {s.task && (
                    <p className="task">
                      <span aria-hidden>▸ </span>
                      {s.task}
                    </p>
                  )}
                  {hint && <p className="step-hint">{hint}</p>}
                  <div className="row">
                    {s.show && (
                      <button onClick={() => onAction(s.show!)} data-testid="step-show">
                        {s.showLabel ?? ACTION_LABEL[s.show.split(':')[0]]}
                      </button>
                    )}
                    {s.check ? (
                      <button className="link" onClick={() => onProgress(markStep(progress, lesson.id, i))} data-testid="step-skip" title="Mark this step done without the check">
                        Skip
                      </button>
                    ) : (
                      <button className="primary" onClick={() => onProgress(markStep(progress, lesson.id, i))} data-testid="step-next">
                        {i === lesson.steps.length - 1 ? 'Finish' : 'Next'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {at >= lesson.steps.length && (
        <div className="lesson-done" data-testid="lesson-complete">
          <b>Lesson complete.</b>
          <div className="row">
            {next && (
              <button className="primary" onClick={() => onLesson(next.id)}>
                Next: {next.title}
              </button>
            )}
            <button onClick={() => onProgress(resetLesson(progress, lesson.id))}>Do it again</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Glossary({ focus }: { focus: string | null }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(focus);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focus) return;
    setQ('');
    setOpen(focus);
    setTimeout(() => list.current?.querySelector(`[data-term-entry="${focus}"]`)?.scrollIntoView({ block: 'start' }), 0);
  }, [focus]);
  const hits = searchGlossary(q);
  const groups = q.trim() ? [{ topic: null as Term['topic'] | null, terms: hits }] : (Object.keys(TOPIC_NAMES) as Term['topic'][]).map((t) => ({ topic: t, terms: GLOSSARY.filter((x) => x.topic === t) }));
  return (
    <div className="glossary" ref={list}>
      <input type="search" placeholder={`Search ${GLOSSARY.length} tailoring terms…`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the glossary" data-testid="glossary-search" />
      {hits.length === 0 && <p className="sub">No term matches "{q}".</p>}
      {groups.map((g) => (
        <section key={g.topic ?? 'hits'}>
          {g.topic && <h3>{TOPIC_NAMES[g.topic]}</h3>}
          <dl>
            {g.terms.map((t) => (
              <div key={t.id} className={`gl-entry ${open === t.id ? 'open' : ''}`} data-term-entry={t.id}>
                <dt>
                  <button onClick={() => setOpen(open === t.id ? null : t.id)} aria-expanded={open === t.id}>
                    {t.term}
                  </button>
                </dt>
                <dd>
                  <p>{t.short}</p>
                  {open === t.id && (
                    <>
                      <p>{t.long}</p>
                      {t.inApp && <p className="gl-app">In the app: {t.inApp}</p>}
                      {t.aka && t.aka.length > 0 && <p className="sub">Also: {t.aka.join(', ')}</p>}
                      {t.related && (
                        <p className="gl-rel">
                          See also:{' '}
                          {t.related.map((r, i) => (
                            <Fragment key={r}>
                              {i > 0 && ', '}
                              <button className="link" onClick={() => setOpen(r)}>
                                {termById(r)?.term ?? r}
                              </button>
                            </Fragment>
                          ))}
                        </p>
                      )}
                    </>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

// ---------- practice exercises, assignments, and making one (for teachers) ----------

function Practice(props: LearnPanelProps) {
  const { assignment, state, progress, onStartExercise, dirty } = props;
  const [teach, setTeach] = useState(false);
  return (
    <div className="practice">
      <StudentCard {...props} />
      {assignment && <AssignmentCard {...props} assignment={assignment} />}
      <h3>Practice exercises</h3>
      <p className="sub">A brief to work to, marked by the app with a comment on anything that is not right yet. Each one starts a new project{dirty ? ' (you will be asked to save your work first)' : ''}.</p>
      <ol className="exercise-list">
        {EXERCISES.map((ex) => (
          <li key={ex.id} className={assignment?.id === ex.id ? 'on' : ''}>
            <div>
              <b>{ex.title}</b>
              <small>
                {ex.level} · {ex.minutes} min · {ex.criteria.length} check{ex.criteria.length === 1 ? '' : 's'}
                {progress.scores?.[ex.id] ? ` · best ${progress.scores[ex.id].best}%` : ''}
              </small>
            </div>
            <button onClick={() => onStartExercise(ex)} data-testid={`exercise-${ex.id}`}>
              {assignment?.id === ex.id ? 'Restart' : 'Start'}
            </button>
          </li>
        ))}
      </ol>
      <h3>For teachers</h3>
      {!teach ? (
        <>
          <p className="sub">Set this design as an assignment: the app suggests a check for each line you changed. Students open the file, work to the brief and hand back their project with a marked worksheet.</p>
          <button className="wide" onClick={() => setTeach(true)} data-testid="teach-open">
            Make an assignment from this project…
          </button>
        </>
      ) : (
        <TeachForm {...props} state={state} defaultSetBy={progress.student?.name ?? ''} onDone={() => setTeach(false)} />
      )}
    </div>
  );
}

function StudentCard({ progress, onStudent, assignment }: LearnPanelProps) {
  const st = assignment?.student ?? progress.student ?? { name: '', group: '' };
  return (
    <div className="student-card">
      <label className="field">
        <span className="field-label">Your name</span>
        <input value={st.name} onChange={(e) => onStudent({ ...st, name: e.target.value })} placeholder="Student name" data-testid="student-name" />
      </label>
      <label className="field">
        <span className="field-label">Class or group</span>
        <input value={st.group} onChange={(e) => onStudent({ ...st, group: e.target.value })} placeholder="e.g. Year 1 tailoring" data-testid="student-group" />
      </label>
    </div>
  );
}

function AssignmentCard(props: LearnPanelProps & { assignment: Assignment }) {
  const { assignment: a, onHandIn, onWorksheet } = props;
  const state = props.assignmentState ?? props.state;
  const [checked, setChecked] = useState(!!a.submittedAt);
  useEffect(() => setChecked(!!a.submittedAt), [a.id, a.submittedAt]);
  const g = grade(a, state);
  return (
    <section className="assignment" data-testid="assignment">
      <div className="as-head">
        <small>{a.submittedAt ? `Handed in ${a.submittedAt.slice(0, 10)}${a.student?.name ? ` by ${a.student.name}` : ''}` : a.setBy ? `Set by ${a.setBy}` : 'Assignment'}</small>
        <h2>{a.title}</h2>
      </div>
      <p className="as-brief">{a.brief}</p>
      <ul className="checks">
        {g.results.map((r, i) => (
          <li key={i} className={checked ? (r.ok ? 'ok' : 'bad') : ''} data-testid={`check-${i}`}>
            <span className="ck" aria-hidden>
              {checked ? (r.ok ? '✓' : '✗') : '○'}
            </span>
            <span>
              {r.label}
              {checked && (
                <>
                  <small className="ck-now">Now: {r.value}</small>
                  {!r.ok && <small className="ck-fb">{r.feedback}</small>}
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
      {checked && (
        <div className="score" data-testid="score">
          <div className="lesson-bar">
            <span style={{ width: `${g.percent}%` }} />
          </div>
          <b>
            {g.passed} of {g.total} checks met
          </b>
          {g.passed === g.total ? ' · Well done.' : ' · Keep going: the comments say what to change.'}
        </div>
      )}
      <div className="row">
        <button className="primary" onClick={() => (setChecked(true), props.onScored?.(a.id, g.percent))} data-testid="check-work">
          {checked ? 'Check again' : 'Check my work'}
        </button>
        <button onClick={onWorksheet} data-testid="worksheet">
          Worksheet PDF
        </button>
        {!a.submittedAt && (
          <button onClick={onHandIn} data-testid="hand-in" title="Save the project with your name, ready to give to your teacher">
            Hand in…
          </button>
        )}
      </div>
    </section>
  );
}

function TeachForm({ state, onMakeAssignment, onDone, defaultSetBy }: LearnPanelProps & { defaultSetBy: string; onDone(): void }) {
  const suggested = useMemo(() => suggestCriteria(state, garmentDef(state.garment).defaults, { tol: 10 }), [state]);
  const [title, setTitle] = useState('');
  const [brief, setBrief] = useState('');
  const [setBy, setSetBy] = useState(defaultSetBy);
  // ticks are kept per check (its kind and line), so a design edit while the form is open never moves them to another check
  const idOf = (c: Criterion) => `${c.kind}:${'key' in c ? c.key : ''}`;
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const isOn = (c: Criterion) => picked[idOf(c)] ?? c.kind !== 'garment';
  const [startFrom, setStartFrom] = useState<'block' | 'design'>('block');
  const criteria: Criterion[] = suggested.filter(isOn);
  return (
    <div className="teach" data-testid="teach-form">
      <label className="field col">
        <span className="field-label">Title</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Senator kaftan for Mr Bangura" data-testid="teach-title" />
      </label>
      <label className="field col">
        <span className="field-label">Brief for the students</span>
        <textarea rows={4} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="What to make, for whom, and anything they must keep to." data-testid="teach-brief" />
      </label>
      <label className="field">
        <span className="field-label">Set by</span>
        <input value={setBy} onChange={(e) => setSetBy(e.target.value)} placeholder="Your name" />
      </label>
      <h3>Checks (from this design)</h3>
      {suggested.map((c) => (
        <label key={idOf(c)} className="check">
          <input type="checkbox" checked={isOn(c)} onChange={(e) => setPicked((x) => ({ ...x, [idOf(c)]: e.target.checked }))} />
          {describeCriterion(c, state.garment, state.unit)}
        </label>
      ))}
      <h3>Students start from</h3>
      <div className="seg">
        <button className={startFrom === 'block' ? 'on' : ''} onClick={() => setStartFrom('block')} title="The plain block on this client's measurements: students make the design themselves">
          The plain block
        </button>
        <button className={startFrom === 'design' ? 'on' : ''} onClick={() => setStartFrom('design')} title="This design as it is: for exercises like fixing a pattern">
          This design
        </button>
      </div>
      <div className="row">
        <button
          className="primary"
          disabled={!title.trim() || !criteria.length}
          onClick={() => (onMakeAssignment({ id: `as-${Date.now().toString(36)}`, title: title.trim(), brief: brief.trim(), setBy: setBy.trim() || undefined, criteria }, startFrom), onDone())}
          data-testid="teach-save"
        >
          Save assignment file…
        </button>
        <button onClick={onDone}>Cancel</button>
      </div>
    </div>
  );
}

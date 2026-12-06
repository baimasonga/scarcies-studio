// The courses window: a student's courses (units of lessons and exercises,
// how far they have got, and the certificate once passed), the teacher's
// class register (records handed in by students) and the teacher's own
// courses. The rules are in learn/courses.ts.

import { useEffect, useMemo, useState } from 'react';
import { COURSES, Course, CourseItem, CourseStatus, StudentRecord, courseStatus, itemTitle, newCourse, recordProgress } from '../../learn/courses';
import { LESSONS, LearnProgress } from '../../learn/lessons';
import { EXERCISES } from '../../learn/assignments';

export type CoursesTab = 'mine' | 'register' | 'make';

export interface School {
  school: string;
  teacher: string;
}

interface Props {
  progress: LearnProgress;
  courses: Course[];
  onCourses(cs: Course[]): void;
  register: StudentRecord[];
  onRegister(r: StudentRecord[]): void;
  school: School;
  onSchool(s: School): void;
  onStudent(st: { name: string; group: string }): void;
  onItem(item: CourseItem): void;
  onCertificate(s: CourseStatus, student: { name: string; group: string }): void;
  onSaveRecord(): void;
  onAddRecord(): void;
  onPrintRegister(course: Course): void;
  onPrintAll(course: Course): void;
  onSaveCourses(): void;
  onOpenCourses(): void;
  initialTab?: CoursesTab;
  onClose(): void;
}

function Bar({ percent, ok }: { percent: number; ok?: boolean }) {
  return (
    <span className={`crs-bar${ok ? ' ok' : ''}`}>
      <i style={{ width: `${percent}%` }} />
    </span>
  );
}

export function CoursesWindow(props: Props) {
  const { progress, onClose } = props;
  const all = useMemo(() => [...COURSES, ...props.courses], [props.courses]);
  const [tab, setTab] = useState<CoursesTab>(props.initialTab ?? 'mine');
  const [courseId, setCourseId] = useState(all[0]?.id);
  const course = all.find((c) => c.id === courseId) ?? all[0];
  const status = course ? courseStatus(course, progress) : null;
  const student = progress.student ?? { name: '', group: '' };

  useEffect(() => {
    const down = (e: KeyboardEvent) => e.key === 'Escape' && (e.preventDefault(), onClose());
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [onClose]);

  const own = props.courses.find((c) => c.id === courseId && c.custom);
  const setOwn = (c: Course) => props.onCourses(props.courses.map((x) => (x.id === c.id ? c : x)));

  const courseList = (pick: (c: Course) => boolean = () => true) => (
    <nav className="col-list crs-list">
      {all.filter(pick).map((c) => {
        const s = courseStatus(c, progress);
        return (
          <button key={c.id} className={`col-item${c.id === course?.id ? ' on' : ''}`} onClick={() => setCourseId(c.id)} data-testid="crs-course">
            <b>{c.title}</b>
            <small>
              {c.level} · {c.hours} h{c.custom ? ` · by ${c.by}` : ''}
            </small>
            {tab === 'mine' && (
              <span className="crs-row">
                <Bar percent={s.percent} ok={s.passed} />
                <small>{s.passed ? s.award : `${s.done}/${s.total}`}</small>
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="lib-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="lib wsdlg crsdlg" role="dialog" aria-label="Courses" data-testid="courses">
        <div className="lib-head">
          <h2>Courses</h2>
          <div className="seg">
            <button className={tab === 'mine' ? 'on' : ''} onClick={() => setTab('mine')} data-testid="crs-tab-mine">
              My courses
            </button>
            <button className={tab === 'register' ? 'on' : ''} onClick={() => setTab('register')} data-testid="crs-tab-register">
              Class register ({props.register.length})
            </button>
            <button className={tab === 'make' ? 'on' : ''} onClick={() => setTab('make')} data-testid="crs-tab-make">
              Make a course
            </button>
          </div>
          <span className="spacer" />
          <button className="x" onClick={onClose} aria-label="Close courses">
            ×
          </button>
        </div>

        {tab === 'mine' && course && status && (
          <div className="col-body">
            {courseList()}
            <div className="crs-main">
              <div className="crs-head">
                <div>
                  <small className="sub">
                    {course.level} · {course.hours} guided hours · pass mark {course.passMark}% on each exercise · by {course.by}
                  </small>
                  <h2>{course.title}</h2>
                  <p>{course.summary}</p>
                </div>
                <div className="crs-score">
                  <b>{status.percent}%</b>
                  <small>
                    {status.done} of {status.total} done
                    {status.average !== null ? ` · average mark ${status.average}%` : ''}
                  </small>
                  <Bar percent={status.percent} ok={status.passed} />
                </div>
              </div>
              <div className="crs-units">
                {status.units.map((u, ui) => (
                  <section key={u.unit.id} className="crs-unit">
                    <h3>
                      Unit {ui + 1}. {u.unit.title}{' '}
                      <small>
                        {u.done}/{u.items.length}
                      </small>
                    </h3>
                    <ol>
                      {u.items.map((it, k) => (
                        <li key={k} className={it.done ? 'done' : ''} data-testid="crs-item">
                          <span className="crs-tick">{it.done ? '✓' : '○'}</span>
                          <span className="crs-kind">{it.item.kind === 'lesson' ? 'Lesson' : 'Exercise'}</span>
                          <span className="crs-title">{it.title}</span>
                          <span className="crs-mark">
                            {it.item.kind === 'lesson'
                              ? it.steps
                                ? `${it.steps[0]} of ${it.steps[1]} steps`
                                : ''
                              : it.at
                                ? `best ${it.score}%${it.score < course.passMark ? `, needs ${course.passMark}%` : ''}`
                                : 'not tried'}
                          </span>
                          <button className="mini" onClick={() => props.onItem(it.item)} data-testid="crs-start">
                            {it.done ? 'Again' : it.item.kind === 'lesson' ? 'Open' : 'Start'}
                          </button>
                        </li>
                      ))}
                    </ol>
                  </section>
                ))}
              </div>
              <div className={`crs-cert${status.passed ? ' ok' : ''}`} data-testid="crs-cert">
                {status.passed ? (
                  <>
                    <div>
                      <b>Passed with {status.award}.</b> Print your certificate: your teacher signs it.
                    </div>
                    <label>
                      Name on the certificate
                      <input value={student.name} onChange={(e) => props.onStudent({ ...student, name: e.target.value })} data-testid="crs-name" />
                    </label>
                    <label>
                      Class
                      <input value={student.group} onChange={(e) => props.onStudent({ ...student, group: e.target.value })} />
                    </label>
                    <button className="primary" disabled={!student.name.trim()} onClick={() => props.onCertificate(status, student)} data-testid="crs-print-cert">
                      Certificate PDF
                    </button>
                  </>
                ) : (
                  <div className="sub">
                    The certificate opens when every lesson is done and every exercise reaches {course.passMark}%. {status.total - status.done} to go.
                  </div>
                )}
                <span className="spacer" />
                <button onClick={props.onSaveRecord} title="A small file with your lessons and marks, for your teacher's class register" data-testid="crs-save-record">
                  Save my record for my teacher…
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'register' && course && (
          <div className="col-body">
            {courseList()}
            <div className="crs-main">
              <div className="ws-toolbar crs-tools">
                <button className="primary" onClick={props.onAddRecord} data-testid="crs-add-record">
                  Add a student's record…
                </button>
                <label>
                  School or workshop
                  <input
                    value={props.school.school}
                    onChange={(e) => props.onSchool({ ...props.school, school: e.target.value })}
                    placeholder="e.g. Freetown Tailoring School"
                    data-testid="crs-school"
                  />
                </label>
                <label>
                  Teacher
                  <input value={props.school.teacher} onChange={(e) => props.onSchool({ ...props.school, teacher: e.target.value })} placeholder="Your name" />
                </label>
                <span className="spacer" />
                <button onClick={() => props.onPrintRegister(course)} disabled={!props.register.length}>
                  Register PDF
                </button>
                <button onClick={() => props.onPrintAll(course)} disabled={!props.register.some((r) => courseStatus(course, recordProgress(r)).passed)} data-testid="crs-print-all">
                  Certificates for everyone who passed
                </button>
              </div>
              <p className="sub crs-note">
                Each student presses "Save my record for my teacher" in My courses and gives you the file. Add the files here: the newest record of each student is kept. Showing <b>{course.title}</b>.
              </p>
              <table className="ws-table crs-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Class</th>
                    {course.units.map((u, i) => (
                      <th key={u.id} title={u.title}>
                        Unit {i + 1}
                      </th>
                    ))}
                    <th>Average</th>
                    <th>Result</th>
                    <th>Record of</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {props.register.map((r) => {
                    const s = courseStatus(course, recordProgress(r));
                    return (
                      <tr key={`${r.student.name}|${r.student.group}`} className={s.passed ? 'pass' : ''} data-testid="crs-reg-row">
                        <td>
                          <b>{r.student.name}</b>
                        </td>
                        <td>{r.student.group}</td>
                        {s.units.map((u) => (
                          <td key={u.unit.id}>
                            {u.done}/{u.items.length}
                          </td>
                        ))}
                        <td>{s.average === null ? '-' : `${s.average}%`}</td>
                        <td>{s.award ?? `Not yet (${s.percent}% done)`}</td>
                        <td className="sub">{r.savedAt.slice(0, 10)}</td>
                        <td>
                          <button className="link danger" onClick={() => props.onRegister(props.register.filter((x) => x !== r))}>
                            Remove
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!props.register.length && <p className="sub crs-note">No records yet.</p>}
            </div>
          </div>
        )}

        {tab === 'make' && (
          <div className="col-body">
            <nav className="col-list crs-list">
              <button
                className="primary wide"
                onClick={() => {
                  const n = newCourse(`My course ${props.courses.length + 1}`, props.school.teacher);
                  props.onCourses([...props.courses, n]);
                  setCourseId(n.id);
                }}
                data-testid="crs-new"
              >
                New course
              </button>
              {props.courses.map((c) => (
                <button key={c.id} className={`col-item${c.id === courseId ? ' on' : ''}`} onClick={() => setCourseId(c.id)}>
                  <b>{c.title}</b>
                  <small>
                    {c.units.reduce((n, u) => n + u.items.length, 0)} items · {c.level}
                  </small>
                </button>
              ))}
              <span className="spacer" />
              <button onClick={props.onSaveCourses} disabled={!props.courses.length}>
                Save courses to a file…
              </button>
              <button onClick={props.onOpenCourses}>Open a courses file…</button>
            </nav>
            {own ? (
              <CourseEditor course={own} onChange={setOwn} onDelete={() => (props.onCourses(props.courses.filter((x) => x.id !== own.id)), setCourseId(all[0]?.id))} />
            ) : (
              <div className="col-empty">
                <h3>Your own courses</h3>
                <p className="sub">
                  Put the app's lessons and exercises in the order you teach them, in units, with your own pass mark. Your students open the courses file you give them; their progress and certificates
                  work the same as the built-in courses. Pick one on the left or make a new one.
                </p>
                {!props.courses.length && (
                  <button
                    className="primary"
                    onClick={() => {
                      const n = newCourse('My course 1', props.school.teacher);
                      props.onCourses([n]);
                      setCourseId(n.id);
                    }}
                  >
                    Make a course
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function CourseEditor({ course: c, onChange, onDelete }: { course: Course; onChange(c: Course): void; onDelete(): void }) {
  const setUnit = (i: number, f: (u: Course['units'][number]) => Course['units'][number]) => onChange({ ...c, units: c.units.map((u, k) => (k === i ? f(u) : u)) });
  const options = [...LESSONS.map((l) => ({ v: `lesson:${l.id}`, label: `Lesson: ${l.title}` })), ...EXERCISES.map((e) => ({ v: `exercise:${e.id}`, label: `Exercise: ${e.title} (${e.level})` }))];
  return (
    <div className="crs-main crs-edit" data-testid="crs-editor">
      <div className="ws-row">
        <label>
          Title
          <input value={c.title} onChange={(e) => onChange({ ...c, title: e.target.value })} data-testid="crs-edit-title" />
        </label>
        <label>
          Level
          <select value={c.level} onChange={(e) => onChange({ ...c, level: e.target.value as Course['level'] })}>
            <option>Beginner</option>
            <option>Intermediate</option>
            <option>Advanced</option>
          </select>
        </label>
        <label>
          Guided hours
          <input type="number" min={1} max={500} value={c.hours} onChange={(e) => onChange({ ...c, hours: Math.max(1, +e.target.value || 1) })} />
        </label>
        <label>
          Pass mark %
          <input type="number" min={0} max={100} value={c.passMark} onChange={(e) => onChange({ ...c, passMark: Math.max(0, Math.min(100, +e.target.value || 0)) })} />
        </label>
        <label>
          By
          <input value={c.by} onChange={(e) => onChange({ ...c, by: e.target.value })} />
        </label>
      </div>
      <label className="crs-sum">
        What the course teaches
        <textarea value={c.summary} onChange={(e) => onChange({ ...c, summary: e.target.value })} />
      </label>
      {c.units.map((u, i) => (
        <section key={u.id} className="crs-unit">
          <div className="ws-row">
            <b>Unit {i + 1}</b>
            <input value={u.title} onChange={(e) => setUnit(i, (x) => ({ ...x, title: e.target.value }))} aria-label="Unit title" />
            <button className="link danger" onClick={() => onChange({ ...c, units: c.units.filter((_, k) => k !== i) })} disabled={c.units.length < 2}>
              Remove unit
            </button>
          </div>
          <ol>
            {u.items.map((it, k) => (
              <li key={k}>
                <span className="crs-kind">{it.kind === 'lesson' ? 'Lesson' : 'Exercise'}</span>
                <span className="crs-title">{itemTitle(it)}</span>
                <button className="mini" disabled={k === 0} onClick={() => setUnit(i, (x) => ({ ...x, items: swap(x.items, k, k - 1) }))} aria-label="Earlier">
                  ↑
                </button>
                <button className="mini" disabled={k === u.items.length - 1} onClick={() => setUnit(i, (x) => ({ ...x, items: swap(x.items, k, k + 1) }))} aria-label="Later">
                  ↓
                </button>
                <button className="mini" onClick={() => setUnit(i, (x) => ({ ...x, items: x.items.filter((_, j) => j !== k) }))} aria-label="Remove">
                  ×
                </button>
              </li>
            ))}
          </ol>
          <select
            value=""
            onChange={(e) => {
              const [kind, id] = e.target.value.split(':') as ['lesson' | 'exercise', string];
              if (id) setUnit(i, (x) => ({ ...x, items: [...x.items, { kind, id }] }));
            }}
            data-testid="crs-add-item"
          >
            <option value="">Add a lesson or exercise…</option>
            {options.map((o) => (
              <option key={o.v} value={o.v}>
                {o.label}
              </option>
            ))}
          </select>
        </section>
      ))}
      <div className="ws-row">
        <button onClick={() => onChange({ ...c, units: [...c.units, { id: `u${Date.now().toString(36)}`, title: `Unit ${c.units.length + 1}`, items: [] }] })}>Add a unit</button>
        <span className="spacer" />
        <button className="link danger" onClick={onDelete}>
          Delete this course
        </button>
      </div>
    </div>
  );
}

function swap<T>(a: T[], i: number, j: number): T[] {
  const b = [...a];
  [b[i], b[j]] = [b[j], b[i]];
  return b;
}

// Courses wired into the studio: the student's progress (from the Learn
// panel), teachers' own courses, the class register and the school's name,
// kept on this computer; certificates and the register printed as PDFs.

import { ReactNode, useEffect, useState } from 'react';
import {
  COURSES,
  Course,
  CourseItem,
  CourseStatus,
  StudentRecord,
  addToRegister,
  courseStatus,
  makeCertificate,
  parseCourses,
  parseRecord,
  recordProgress,
  serializeCourses,
  serializeRecord,
} from '../../learn/courses';
import { LearnProgress } from '../../learn/lessons';
import { certificateSheet, registerSheets } from '../../export/certificate';
import { buildPdf } from '../../export/pdf';
import { openText, saveBytes } from '../../platform';
import type { Command } from '../commands';
import type { Notice } from './helpers';
import { CoursesTab, CoursesWindow, School } from './CoursesWindow';

const COURSES_KEY = 'scarcies-studio.courses.v1';
const REGISTER_KEY = 'scarcies-studio.register.v1';
const SCHOOL_KEY = 'scarcies-studio.school.v1';

function loadJson<T>(key: string, parse: (t: string) => T, empty: T): T {
  try {
    const t = localStorage.getItem(key);
    if (t) return parse(t);
  } catch {
    /* unreadable: start empty */
  }
  return empty;
}
function keep(key: string, text: string, setNotice: (n: Notice) => void) {
  try {
    localStorage.setItem(key, text);
  } catch (e) {
    setNotice({ kind: 'error', text: `Could not keep this on this computer (${(e as Error).name}).` });
  }
}

const today = () => new Date().toISOString().slice(0, 10);
const slug = (s: string) =>
  s
    .replace(/[^\w\- ]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase() || 'student';

interface Args {
  progress: LearnProgress;
  onStudent(st: { name: string; group: string }): void;
  onLesson(id: string): void;
  onExercise(id: string): void;
  setNotice: (n: Notice | null) => void;
}

export function useCourses({ progress, onStudent, onLesson, onExercise, setNotice }: Args) {
  const [courses, setCourses] = useState<Course[]>(() => loadJson(COURSES_KEY, (t) => parseCourses(t), []));
  const [register, setRegister] = useState<StudentRecord[]>(() => loadJson(REGISTER_KEY, (t) => (JSON.parse(t) as string[]).map((x) => parseRecord(x)), []));
  const [school, setSchool] = useState<School>(() => loadJson(SCHOOL_KEY, (t) => ({ school: '', teacher: '', ...JSON.parse(t) }), { school: '', teacher: '' }));
  const [open, setOpen] = useState<CoursesTab | null>(null);

  useEffect(() => keep(COURSES_KEY, serializeCourses(courses), setNotice), [courses]);
  useEffect(() => keep(REGISTER_KEY, JSON.stringify(register.map((r) => serializeRecord(recordProgress(r), r.savedAt))), setNotice), [register]);
  useEffect(() => keep(SCHOOL_KEY, JSON.stringify(school), setNotice), [school]);

  const pdf = { name: 'PDF', extensions: ['pdf'] };
  const certificate = async (s: CourseStatus, st: { name: string; group: string }) => {
    const cert = makeCertificate(s, st, today(), { school: school.school || undefined, teacher: school.teacher || undefined });
    if (!cert) return;
    const written = await saveBytes(
      `${slug(st.name)}-${slug(s.course.title)}-certificate.pdf`,
      buildPdf([certificateSheet(cert)], { title: `${s.course.title}: certificate for ${st.name}` }),
      pdf,
      'application/pdf',
    );
    if (written) setNotice({ kind: 'info', text: `Saved the certificate ${written} (check code ${cert.code})` });
  };
  const saveRecord = async () => {
    if (!progress.student?.name.trim()) return setNotice({ kind: 'warn', text: 'Type your name in the Learn panel (Practice) first, so your teacher knows whose record it is.' });
    const written = await saveBytes(`${slug(progress.student.name)}-record.json`, serializeRecord(progress, new Date().toISOString()), { name: 'Student record', extensions: ['json'] }, 'application/json');
    if (written) setNotice({ kind: 'info', text: `Saved your record ${written}. Give it to your teacher.` });
  };
  const addRecord = async () => {
    try {
      const f = await openText({ name: 'Student record', extensions: ['json'] });
      if (!f) return;
      const r = parseRecord(f.text);
      setRegister((reg) => addToRegister(reg, r));
      setNotice({ kind: 'info', text: `Added ${r.student.name}${r.student.group ? ` (${r.student.group})` : ''} to the register.` });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    }
  };
  const printRegister = async (c: Course) => {
    const rows = register.map((r) => ({ name: r.student.name, group: r.student.group, status: courseStatus(c, recordProgress(r)) }));
    const written = await saveBytes(
      `register-${slug(c.title)}.pdf`,
      buildPdf(registerSheets(rows, c.title, today(), school.school || undefined), { title: `${c.title}: class register` }),
      pdf,
      'application/pdf',
    );
    if (written) setNotice({ kind: 'info', text: `Exported ${written}` });
  };
  const printAll = async (c: Course) => {
    const certs = register
      .map((r) => makeCertificate(courseStatus(c, recordProgress(r)), r.student, today(), { school: school.school || undefined, teacher: school.teacher || undefined }))
      .filter((x) => x !== null);
    if (!certs.length) return;
    const written = await saveBytes(`certificates-${slug(c.title)}.pdf`, buildPdf(certs.map(certificateSheet), { title: `${c.title}: certificates` }), pdf, 'application/pdf');
    if (written) setNotice({ kind: 'info', text: `Exported ${certs.length} certificate${certs.length === 1 ? '' : 's'} to ${written}` });
  };
  const saveCourses = async () => {
    const written = await saveBytes('courses.json', serializeCourses(courses), { name: 'Courses', extensions: ['json'] }, 'application/json');
    if (written) setNotice({ kind: 'info', text: `Saved ${courses.length} course${courses.length === 1 ? '' : 's'} to ${written}. Give the file to your students.` });
  };
  const openCourses = async () => {
    try {
      const f = await openText({ name: 'Courses', extensions: ['json'] });
      if (!f) return;
      const got = parseCourses(f.text);
      setCourses((cs) => [...cs.filter((c) => !got.some((g) => g.id === c.id)), ...got]);
      setNotice({ kind: 'info', text: `Added ${got.length} course${got.length === 1 ? '' : 's'}: ${got.map((c) => c.title).join(', ')}.` });
    } catch (e) {
      setNotice({ kind: 'error', text: (e as Error).message });
    }
  };
  const item = (it: CourseItem) => {
    setOpen(null);
    if (it.kind === 'lesson') onLesson(it.id);
    else onExercise(it.id);
  };

  const passed = [...COURSES, ...courses].filter((c) => courseStatus(c, progress).passed).length;
  const commands: Command[] = [
    {
      id: 'help.courses',
      group: 'Help',
      label: passed ? `Courses and certificates (${passed} passed)…` : 'Courses and certificates…',
      keys: 'Ctrl+Shift+U',
      global: true,
      keywords: 'course certificate school class student teacher register syllabus diploma',
      hint: 'Lessons and exercises in units, with a certificate when passed',
      run: () => setOpen('mine'),
    },
    { id: 'help.register', group: 'Help', label: 'Class register (for teachers)…', keywords: 'teacher students marks records certificates', run: () => setOpen('register') },
  ];

  const dialogs: ReactNode = open ? (
    <CoursesWindow
      progress={progress}
      courses={courses}
      onCourses={setCourses}
      register={register}
      onRegister={setRegister}
      school={school}
      onSchool={setSchool}
      onStudent={onStudent}
      onItem={item}
      onCertificate={certificate}
      onSaveRecord={saveRecord}
      onAddRecord={addRecord}
      onPrintRegister={printRegister}
      onPrintAll={printAll}
      onSaveCourses={saveCourses}
      onOpenCourses={openCourses}
      initialTab={open}
      onClose={() => setOpen(null)}
      key={open}
    />
  ) : null;

  return { commands, dialogs, open: open !== null };
}

import { type ReactNode, useCallback, useEffect, useState } from "react";
import { api } from "../api";
import LearnerCombobox from "../components/LearnerCombobox";
import { useT } from "../i18n";
import type { AdminTeacher, AdminTeacherRoster } from "../types";

type LinkableStudent = { id: number; email: string; name: string };

export default function AdminTeachers() {
  const { t } = useT();
  const [teachers, setTeachers] = useState<AdminTeacher[]>([]);
  const [teacherId, setTeacherId] = useState<number | null>(null);
  const [roster, setRoster] = useState<AdminTeacherRoster | null>(null);
  const [allCandidates, setAllCandidates] = useState<LinkableStudent[]>([]);
  const [studentId, setStudentId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [addOk, setAddOk] = useState("");
  const [busy, setBusy] = useState(false);
  const [candidatesBusy, setCandidatesBusy] = useState(false);

  const loadTeachers = useCallback(() => api.getAdminTeachers().then((r) => setTeachers(r.teachers)), []);

  const loadRoster = useCallback((id: number) => api.getAdminTeacherStudents(id).then(setRoster), []);

  const loadCandidates = useCallback((id: number) => {
    setCandidatesBusy(true);
    return api
      .getAdminTeacherLinkableStudents(id, "")
      .then((r) => setAllCandidates(r.students))
      .finally(() => setCandidatesBusy(false));
  }, []);

  useEffect(() => {
    loadTeachers().catch((err: Error) => setError(err.message));
  }, [loadTeachers]);

  useEffect(() => {
    if (teacherId === null) {
      setRoster(null);
      setAllCandidates([]);
      setStudentId(null);
      return;
    }
    setStudentId(null);
    loadRoster(teacherId).catch((err: Error) => setError(err.message));
    loadCandidates(teacherId).catch((err: Error) => setError(err.message));
  }, [teacherId, loadRoster, loadCandidates]);

  async function onAdd(event: React.FormEvent) {
    event.preventDefault();
    if (teacherId === null || studentId === null) {
      return;
    }
    setError("");
    setAddOk("");
    setBusy(true);
    try {
      const result = await api.addAdminTeacherStudent(teacherId, { studentId });
      setAddOk(t("admin.teachers.addLinked", { email: result.email }));
      setStudentId(null);
      await Promise.all([loadRoster(teacherId), loadCandidates(teacherId)]);
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(String(err));
      }
    } finally {
      setBusy(false);
    }
  }

  async function removeStudent(id: number) {
    if (teacherId === null) {
      return;
    }
    setError("");
    try {
      await api.removeAdminTeacherStudent(teacherId, id);
      await Promise.all([loadRoster(teacherId), loadCandidates(teacherId)]);
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(String(err));
      }
    }
  }

  async function revokeInvite(inviteEmail: string) {
    if (teacherId === null) {
      return;
    }
    setError("");
    try {
      await api.revokeAdminTeacherInvite(teacherId, inviteEmail);
      await loadRoster(teacherId);
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(String(err));
      }
    }
  }

  const foundTeacher = teachers.find((row) => row.id === teacherId);
  let selected: AdminTeacher | null = null;
  if (foundTeacher !== undefined) {
    selected = foundTeacher;
  }

  let errorNode: ReactNode = null;
  if (error !== "") {
    errorNode = <p className="error">{error}</p>;
  }

  let selectValue: number | string = "";
  if (teacherId !== null) {
    selectValue = teacherId;
  }

  let teacherPickerContent: ReactNode = null;
  if (teachers.length === 0) {
    teacherPickerContent = <p className="muted small">{t("admin.teachers.noTeachers")}</p>;
  } else {
    teacherPickerContent = (
      <label className="admin-field">
        <span className="admin-field-label">{t("admin.teachers.pickLabel")}</span>
        <select
          value={selectValue}
          onChange={(event) => {
            if (event.target.value !== "") {
              setTeacherId(Number(event.target.value));
            } else {
              setTeacherId(null);
            }
          }}
        >
          <option value="">{t("admin.teachers.pickPlaceholder")}</option>
          {teachers.map((teacher) => (
            <option key={teacher.id} value={teacher.id}>
              {teacher.name} ({teacher.email})
            </option>
          ))}
        </select>
      </label>
    );
  }

  let rosterSection: ReactNode = null;
  if (selected !== null && roster !== null) {
    let addDisabled = false;
    if (busy === true || studentId === null || candidatesBusy === true) {
      addDisabled = true;
    }

    let addButtonLabel = t("admin.teachers.addBtn");
    if (busy === true) {
      addButtonLabel = t("common.loading");
    }

    let addOkNode: ReactNode = null;
    if (addOk !== "") {
      addOkNode = <p className="muted small">{addOk}</p>;
    }

    let pendingSection: ReactNode = null;
    if (roster.pendingStudents.length > 0) {
      pendingSection = (
        <div className="card" style={{ marginTop: 18 }}>
          <h3 className="admin-subtitle">{t("admin.teachers.pendingTitle")}</h3>
          <ul className="admin-list admin-pending-list">
            {roster.pendingStudents.map((row) => (
              <li key={row.email}>
                <div>
                  <strong>{row.email}</strong>
                  <span className="muted small">{t("admin.teachers.pendingBadge")}</span>
                </div>
                <button type="button" className="button" onClick={() => void revokeInvite(row.email)}>
                  {t("admin.teachers.revokeInvite")}
                </button>
              </li>
            ))}
          </ul>
        </div>
      );
    }

    let studentsListContent: ReactNode = null;
    if (roster.students.length === 0) {
      studentsListContent = <p className="muted small">{t("admin.teachers.empty")}</p>;
    } else {
      studentsListContent = (
        <ul className="admin-list">
          {roster.students.map((student) => (
            <li key={student.id}>
              <div>
                <strong>{student.name}</strong>
                <span className="muted small">{student.email}</span>
              </div>
              <button type="button" className="button" onClick={() => void removeStudent(student.id)}>
                {t("admin.teachers.remove")}
              </button>
            </li>
          ))}
        </ul>
      );
    }

    rosterSection = (
      <>
        <div className="card" style={{ marginTop: 18 }}>
          <h2>{t("admin.teachers.rosterTitle", { name: selected.name })}</h2>
          <p className="muted small">{t("admin.teachers.pickStudentHint")}</p>
          <form className="admin-search" autoComplete="off" onSubmit={(event) => void onAdd(event)}>
            <LearnerCombobox
              key={teacherId}
              students={allCandidates}
              selectedId={studentId}
              onSelect={setStudentId}
              busy={candidatesBusy}
            />
            <button type="submit" className="button primary" disabled={addDisabled}>
              {addButtonLabel}
            </button>
          </form>
          {addOkNode}
        </div>

        {pendingSection}

        <div className="card" style={{ marginTop: 18 }}>
          <h3 className="admin-subtitle">{t("admin.teachers.listTitle")}</h3>
          {studentsListContent}
        </div>
      </>
    );
  }

  return (
    <div className="admin-tab-panel">
      <p className="muted small">{t("admin.teachers.hint")}</p>
      {errorNode}

      <div className="card">
        <h2>{t("admin.teachers.pickTitle")}</h2>
        {teacherPickerContent}
      </div>

      {rosterSection}
    </div>
  );
}

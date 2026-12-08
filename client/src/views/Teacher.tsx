import { Navigate } from "react-router-dom";
import { useAuth } from "../auth";
import { useT } from "../i18n";
import TeacherStudents from "./TeacherStudents";

export default function Teacher() {
  const { user } = useAuth();
  const { t } = useT();

  if (user === null || user.isTeacher === false) {
    return <Navigate to="/" replace />;
  }

  return (
    <>
      <div className="eyebrow">{t("teacher.eyebrow")}</div>
      <h1>{t("teacher.title")}</h1>
      <p className="muted">{t("teacher.hint")}</p>
      <TeacherStudents readOnly />
    </>
  );
}

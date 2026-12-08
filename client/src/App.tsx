import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth";
import { useT } from "./i18n";
import Layout from "./components/Layout";
import Account from "./views/Account";
import Admin from "./views/Admin";
import Teacher from "./views/Teacher";
import Courses from "./views/Courses";
import Dashboard from "./views/Dashboard";
import FromText from "./views/FromText";
import Login from "./views/Login";
import Mistakes from "./views/Mistakes";
import Practice from "./views/Practice";
import Profiles from "./views/Profiles";
import Register from "./views/Register";
import Suggest from "./views/Suggest";
import Share from "./views/Share";
import Vocabulary from "./views/Vocabulary";
import WordForm from "./views/WordForm";
import AddHub from "./views/AddHub";
import Progress from "./views/Progress";
import ProfileHub from "./views/ProfileHub";

function RequireAuth() {
  const { user, ready } = useAuth();
  const { t } = useT();
  if (ready === false) {
    return <p className="muted auth-loading">{t("auth.loading")}</p>;
  }
  if (user === null) {
    return <Navigate to="/login" replace />;
  }
  return <Outlet />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/share/:token" element={<Share />} />
      <Route element={<RequireAuth />}>
        <Route element={<Layout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/courses" element={<Courses />} />
          <Route path="/vocabulary" element={<Vocabulary />} />
          <Route path="/add" element={<AddHub />} />
          <Route path="/progress" element={<Progress />} />
          <Route path="/profile" element={<ProfileHub />} />
          <Route path="/words/new" element={<Navigate to="/add?tab=word" replace />} />
          <Route path="/words/:id" element={<WordForm />} />
          <Route path="/from-text" element={<FromText />} />
          <Route path="/suggest" element={<Suggest />} />
          <Route path="/practice" element={<Practice />} />
          <Route path="/mistakes" element={<Mistakes />} />
          <Route path="/profiles" element={<Profiles />} />
          <Route path="/settings" element={<Account />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/teacher" element={<Teacher />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Route>
    </Routes>
  );
}

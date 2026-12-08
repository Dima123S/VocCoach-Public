import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { useT } from "./i18n";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type">;

export function PasswordField(props: Props) {
  const { t } = useT();
  const [visible, setVisible] = useState(false);

  let label: string;
  let inputType: string;
  let icon: ReactNode;
  if (visible === true) {
    label = t("auth.hidePassword");
    inputType = "text";
    icon = <EyeOff />;
  } else {
    label = t("auth.showPassword");
    inputType = "password";
    icon = <Eye />;
  }

  return (
    <div className="password-field">
      <input {...props} type={inputType} />
      <button
        type="button"
        className="password-toggle"
        onClick={() => setVisible((open) => open === false)}
        aria-label={label}
        title={label}
      >
        {icon}
      </button>
    </div>
  );
}

function Eye() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOff() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 3l18 18" />
      <path d="M10.6 10.6a3 3 0 004.2 4.2" />
      <path d="M9.9 5.1A10.6 10.6 0 0112 5c6.5 0 10 7 10 7a16.9 16.9 0 01-3.2 3.8" />
      <path d="M6.1 6.1C3.9 7.8 2 12 2 12s3.5 7 10 7a10.4 10.4 0 004.1-.8" />
    </svg>
  );
}

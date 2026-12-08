import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth";
import { useT } from "../i18n";
import { Mascot } from "../mascot";
import { useProfile } from "../profile";
import {
  WALKTHROUGH_OPEN_EVENT,
  isWalkthroughDone,
  markWalkthroughDone,
} from "../walkthrough";

const STEPS = [
  { titleKey: "walkthrough.s1.title", bodyKey: "walkthrough.s1.body" },
  { titleKey: "walkthrough.s2.title", bodyKey: "walkthrough.s2.body" },
  { titleKey: "walkthrough.s3.title", bodyKey: "walkthrough.s3.body" },
  { titleKey: "walkthrough.s4.title", bodyKey: "walkthrough.s4.body" },
  { titleKey: "walkthrough.s5.title", bodyKey: "walkthrough.s5.body" },
] as const;

export default function Walkthrough() {
  const { user } = useAuth();
  const { current, ready } = useProfile();
  const { t } = useT();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const offeredRef = useRef(false);

  const openTour = useCallback(() => {
    setStep(0);
    setOpen(true);
  }, []);

  const close = useCallback(
    (done: boolean) => {
      if (user !== null && done === true) {
        markWalkthroughDone(user.id);
      }
      setOpen(false);
      setStep(0);
    },
    [user],
  );

  let userId: number | null = null;
  if (user !== null) {
    userId = user.id;
  }
  let currentId: number | null = null;
  if (current !== null) {
    currentId = current.id;
  }

  useEffect(() => {
    if (
      user === null ||
      ready === false ||
      current === null ||
      offeredRef.current === true
    ) {
      return;
    }
    if (isWalkthroughDone(user.id) === true) {
      return;
    }
    offeredRef.current = true;
    const timer = window.setTimeout(openTour, 800);
    return () => window.clearTimeout(timer);
  }, [userId, ready, currentId, openTour]);

  useEffect(() => {
    function onReplay() {
      openTour();
    }
    window.addEventListener(WALKTHROUGH_OPEN_EVENT, onReplay);
    return () => window.removeEventListener(WALKTHROUGH_OPEN_EVENT, onReplay);
  }, [openTour]);

  useEffect(() => {
    if (open === false) {
      return;
    }
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (open === false || user === null) {
    return null;
  }

  const total = STEPS.length;
  const currentStep = STEPS[step];
  const last = step === total - 1;

  let mascotMood: "cheer" | "idle" = "idle";
  if (last === true) {
    mascotMood = "cheer";
  }

  let backAction: ReactNode;
  if (step > 0) {
    backAction = (
      <button type="button" className="button" onClick={() => setStep((s) => s - 1)}>
        {t("walkthrough.back")}
      </button>
    );
  } else {
    backAction = <span className="walkthrough__actions-spacer" aria-hidden="true" />;
  }

  let primaryAction: ReactNode;
  if (last === true) {
    primaryAction = (
      <button
        type="button"
        className="button primary"
        onClick={() => {
          close(true);
          navigate("/practice?mode=gap");
        }}
      >
        {t("walkthrough.finish")}
      </button>
    );
  } else {
    primaryAction = (
      <button type="button" className="button primary" onClick={() => setStep((s) => s + 1)}>
        {t("walkthrough.next")}
      </button>
    );
  }

  return createPortal(
    <div className="walkthrough" role="presentation">
      <button
        type="button"
        className="walkthrough__backdrop"
        aria-label={t("walkthrough.skip")}
        onClick={() => close(true)}
      />
      <div
        className="walkthrough__card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="walkthrough-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="walkthrough__head">
          <p className="walkthrough__progress muted small">
            {t("walkthrough.progress", { n: step + 1, total })}
          </p>
          <button type="button" className="walkthrough__skip text-link" onClick={() => close(true)}>
            {t("walkthrough.skip")}
          </button>
        </div>
        <div className="walkthrough__mascot">
          <Mascot mood={mascotMood} size={80} />
        </div>
        <h2 id="walkthrough-title" className="walkthrough__title">{t(currentStep.titleKey)}</h2>
        <p className="walkthrough__body">{t(currentStep.bodyKey)}</p>
        <div className="walkthrough__dots" aria-hidden="true">
          {STEPS.map((_, index) => {
            let dotClass: string | undefined = undefined;
            if (index === step) {
              dotClass = "is-on";
            }
            return <span key={index} className={dotClass} />;
          })}
        </div>
        <div className="walkthrough__actions">
          {backAction}
          {primaryAction}
        </div>
      </div>
    </div>,
    document.body,
  );
}

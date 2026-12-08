import { useEffect, useState } from "react";
import { useT } from "../i18n";

export default function ScrollDownHint() {
  const { t } = useT();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    function update() {
      const doc = document.documentElement;
      const remaining = doc.scrollHeight - (window.scrollY + window.innerHeight);
      setVisible(remaining > 80);
    }
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    const timer = window.setInterval(update, 800);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.clearInterval(timer);
    };
  }, []);

  if (visible === false) {
    return null;
  }

  return (
    <button
      type="button"
      className="scroll-down-hint"
      aria-label={t("ui.scrollDown")}
      onClick={() => {
        window.scrollBy({ top: Math.min(window.innerHeight * 0.7, 420), behavior: "smooth" });
      }}
    >
      <span aria-hidden="true">↓</span>
    </button>
  );
}

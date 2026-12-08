import type { ReactNode } from "react";
import { useT } from "../i18n";
import { VOCAB_TOPICS } from "../topics";

type Props = {
  value: string;
  onChange: (topic: string) => void;
  allowAny?: boolean;
  allowCustom?: boolean;
};

export default function TopicPick({ value, onChange, allowAny = false, allowCustom = false }: Props) {
  const { t } = useT();
  const known = (VOCAB_TOPICS as readonly string[]).includes(value);
  const custom = value === "other" || (value !== "" && known === false);

  let anyButton: ReactNode = null;
  if (allowAny === true) {
    let anyClass = "topic-pick__btn";
    if (value === "") {
      anyClass = "topic-pick__btn selected";
    }
    anyButton = (
      <button
        type="button"
        role="option"
        aria-selected={value === ""}
        className={anyClass}
        onClick={() => onChange("")}
      >
        {t("suggest.anyTopic")}
      </button>
    );
  }

  let customButton: ReactNode = null;
  if (allowCustom === true) {
    let customClass = "topic-pick__btn";
    if (custom === true) {
      customClass = "topic-pick__btn selected";
    }
    customButton = (
      <button
        type="button"
        role="option"
        aria-selected={custom}
        className={customClass}
        onClick={() => {
          if (known === true || value === "") {
            onChange("other");
          } else {
            onChange(value);
          }
        }}
      >
        {t("suggest.topics.other")}
      </button>
    );
  }

  let customInput: ReactNode = null;
  if (allowCustom === true && custom === true) {
    customInput = (
      <input
        className="topic-pick__custom"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={t("word.topicCustom")}
        autoFocus
      />
    );
  }

  return (
    <div className="topic-pick">
      <div className="topic-pick__grid" role="listbox" aria-label={t("suggest.topic")}>
        {anyButton}
        {VOCAB_TOPICS.map((item) => {
          let itemClass = "topic-pick__btn";
          if (value === item) {
            itemClass = "topic-pick__btn selected";
          }
          return (
            <button
              key={item}
              type="button"
              role="option"
              aria-selected={value === item}
              className={itemClass}
              onClick={() => onChange(item)}
            >
              {t(`suggest.topics.${item}`)}
            </button>
          );
        })}
        {customButton}
      </div>
      {customInput}
    </div>
  );
}

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useT } from "../i18n";

export type LearnerOption = { id: number; email: string; name: string };

function labelFor(student: LearnerOption) {
  return `${student.name} — ${student.email}`;
}

type Props = {
  students: LearnerOption[];
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  busy?: boolean;
};

export default function LearnerCombobox({ students, selectedId, onSelect, busy = false }: Props) {
  const { t } = useT();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 1) {
      return [];
    }
    return students
      .filter(
        (student) =>
          student.name.toLowerCase().includes(q) || student.email.toLowerCase().includes(q),
      )
      .slice(0, 20);
  }, [students, query]);

  useEffect(() => {
    if (selectedId === null || selectedId === 0) {
      setQuery("");
      return;
    }
    const row = students.find((student) => student.id === selectedId);
    if (row !== undefined) {
      setQuery(labelFor(row));
    }
  }, [selectedId, students]);

  useEffect(() => {
    function onDocClick(event: MouseEvent) {
      const rootEl = rootRef.current;
      if (rootEl === null || rootEl.contains(event.target as Node) === false) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    setHighlight(0);
  }, [query, filtered.length]);

  function choose(student: LearnerOption) {
    onSelect(student.id);
    setQuery(labelFor(student));
    setOpen(false);
  }

  function onInputChange(value: string) {
    setQuery(value);
    onSelect(null);
    setOpen(true);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (open === false || filtered.length === 0) {
      if (event.key === "ArrowDown" && query.trim().length >= 1) {
        setOpen(true);
      }
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlight((index) => (index + 1) % filtered.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlight((index) => (index - 1 + filtered.length) % filtered.length);
    } else if (event.key === "Enter") {
      const highlighted = filtered[highlight];
      if (highlighted !== undefined) {
        event.preventDefault();
        choose(highlighted);
      }
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  const showList = open === true && query.trim().length >= 1 && busy === false;

  let listNode: ReactNode = null;
  if (showList === true && filtered.length > 0) {
    listNode = (
      <ul id={listId} className="learner-combobox-list" role="listbox">
        {filtered.map((student, index) => {
          let itemClass: string | undefined = undefined;
          if (highlight === index) {
            itemClass = "selected";
          }
          return (
            <li
              key={student.id}
              role="option"
              aria-selected={highlight === index}
              className={itemClass}
              onMouseDown={(event) => {
                event.preventDefault();
                choose(student);
              }}
            >
              <strong>{student.name}</strong>
              <span className="muted small">{student.email}</span>
            </li>
          );
        })}
      </ul>
    );
  }

  let emptyNode: ReactNode = null;
  if (showList === true && filtered.length === 0) {
    emptyNode = (
      <p className="learner-combobox-empty muted small">{t("admin.teachers.noCandidates")}</p>
    );
  }

  return (
    <div className="learner-combobox" ref={rootRef}>
      <input
        type="search"
        role="combobox"
        aria-expanded={showList === true && filtered.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        value={query}
        disabled={busy}
        placeholder={t("admin.teachers.comboboxPlaceholder")}
        aria-label={t("admin.teachers.pickStudent")}
        autoComplete="off"
        onChange={(event) => onInputChange(event.target.value)}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      {listNode}
      {emptyNode}
    </div>
  );
}

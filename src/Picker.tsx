import { useState, useRef, useEffect } from "react";
import { score } from "./model";
export function Picker({
  title,
  items,
  choose,
  close,
}: {
  title: string;
  items: { id: string; label: string; hint: string; disabled: boolean }[];
  choose: (id: string) => void;
  close: () => void;
}) {
  const [query, search] = useState(""),
    [index, set] = useState(0);
  const ref = useRef<HTMLDialogElement>(null);
  const rows = items
    .filter((i) => isFinite(score(i.label, query)))
    .sort((a, b) => score(a.label, query) - score(b.label, query));
  useEffect(() => {
    ref.current!.showModal();
  }, []);
  useEffect(() => {
    ref.current
      ?.querySelector(".selected")
      ?.scrollIntoView({ block: "nearest" });
  }, [index, query]);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          set(
            (index + (e.key === "ArrowDown" ? 1 : -1) + rows.length) %
              (rows.length || 1),
          );
        }
        if (e.key === "Enter") {
          e.preventDefault();
          if (rows[index] && !rows[index].disabled) choose(rows[index].id);
        }
      }}
    >
      <input
        autoFocus
        role="combobox"
        aria-expanded="true"
        aria-controls="choices"
        aria-activedescendant={rows[index] ? "choice-" + index : undefined}
        placeholder={title}
        aria-label={title}
        value={query}
        onChange={(e) => {
          search(e.target.value);
          set(0);
        }}
      />
      <div role="listbox" id="choices" aria-label={title}>
        {rows.map((item, i) => (
          <button
            tabIndex={-1}
            role="option"
            aria-selected={i === index}
            id={"choice-" + i}
            disabled={item.disabled}
            key={item.id}
            className={i === index ? "selected" : ""}
            onClick={() => choose(item.id)}
          >
            <span>{item.label}</span>
            <kbd>{item.hint}</kbd>
          </button>
        ))}
        {!rows.length && <p>{query ? "No matches" : "No recent files"}</p>}
      </div>
    </dialog>
  );
}

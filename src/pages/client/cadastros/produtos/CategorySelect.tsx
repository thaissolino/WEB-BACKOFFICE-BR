import { useMemo, useRef, useState } from "react";
import { ArrowLeftRight, ChevronDown } from "lucide-react";
import { OverlaySearch, useDismissable } from "./SelectOverlay";
import type { FlatOption } from "./categoryModel";

function matches(item: FlatOption, query: string) {
  if (!item) return false;
  if (!query) return true;
  const label = typeof item.label === "string" ? item.label : "";
  return label.toLowerCase().includes(query);
}

export default function CategorySelect({
  selected,
  onChange,
  multiple = false,
  required = false,
  labelledBy,
  placeholder,
  options,
  disabled,
}: {
  selected: string[];
  onChange: (next: string[]) => void;
  multiple?: boolean;
  required?: boolean;
  labelledBy?: string;
  placeholder: string;
  options: FlatOption[];
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const q = query.trim().toLowerCase();
  const items = useMemo(() => options.filter((item) => matches(item, q)), [options, q]);

  useDismissable(open, () => setOpen(false), wrapRef);

  const optionIds = options.filter((item) => item && item.id).map((item) => item.id)
  const allSelected = optionIds.length > 0 && optionIds.every((id) => selected.includes(id))
  const closedLabel = selected.length === 0
    ? placeholder
    : allSelected
      ? "Todos"
      : selected.map((id) => {
          const label = options.find((item) => item && item.id === id)?.label
          return typeof label === "string" && label.trim() ? label : id
        }).join(", ")

  function reverseSelection() {
    onChange(optionIds.filter((id) => !selected.includes(id)))
  }

  function selectAll() {
    onChange(allSelected ? [] : optionIds)
  }

  function toggle(id: string) {
    if (!multiple) {
      onChange(id ? [id] : []);
      setOpen(false);
      return;
    }
    onChange(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id]);
  }

  return (
    <div className="pdv-prod-select" ref={wrapRef} data-open={open ? "true" : undefined}>
      <button
        className="pdv-prod-select-trigger"
        type="button"
        aria-labelledby={labelledBy}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-required={required || undefined}
        data-invalid={required && selected.length === 0 ? "true" : undefined}
        disabled={disabled}
        onClick={() => {
          if (disabled) return
          setOpen((current) => !current);
          setQuery("");
        }}
      >
        <span>{closedLabel}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open ? (
        <div className="pdv-prod-overlay">
          <OverlaySearch
            value={query}
            onChange={setQuery}
            extra={
              multiple ? (
                <button className="pdv-prod-overlay-swap" type="button" aria-label="Inverter seleção" onClick={reverseSelection}>
                  <ArrowLeftRight size={14} strokeWidth={2.2} aria-hidden="true" />
                </button>
              ) : null
            }
          />
          <ul
            className="pdv-prod-opt-list"
            role="listbox"
            aria-multiselectable={multiple || undefined}
            aria-label="Categoria"
          >
            <li>
              {multiple ? (
                <label className="pdv-prod-check">
                  <input type="checkbox" checked={allSelected} onChange={selectAll} />
                  Selecione
                </label>
              ) : (
                <button
                  className="pdv-prod-opt"
                  type="button"
                  role="option"
                  aria-selected={selected.length === 0}
                  data-active={selected.length === 0 ? "true" : undefined}
                  onClick={() => toggle("")}
                >
                  Selecione
                </button>
              )}
            </li>
            {items.map((item) => {
              const checked = selected.includes(item.id);
              const nome = typeof item.label === "string" ? item.label : "";
              const mark = item.depth > 0 ? `» ${nome}` : nome;
              if (multiple) {
                return (
                  <li key={item.id}>
                    <label className="pdv-prod-check" style={{ paddingLeft: 10 + item.depth * 18 }}>
                      <input type="checkbox" checked={checked} onChange={() => toggle(item.id)} />
                      {mark}
                    </label>
                  </li>
                );
              }
              return (
                <li key={item.id}>
                  <button
                    className="pdv-prod-opt"
                    type="button"
                    role="option"
                    aria-selected={checked}
                    data-active={checked ? "true" : undefined}
                    style={{ paddingLeft: 12 + item.depth * 18 }}
                    onClick={() => toggle(item.id)}
                  >
                    {mark}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

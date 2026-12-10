import { useMemo, useState } from "react";
import { buildSearchDocs, searchDocs, type Board, type SearchSort, type SearchType } from "@/lib/budget/model";

const TYPES: { id: "all" | SearchType; label: string }[] = [
  { id: "all", label: "همه" },
  { id: "tx", label: "تراکنش" },
  { id: "installment", label: "قسط" },
  { id: "allowance", label: "پول تو جیبی" },
  { id: "section", label: "بخش‌ها" },
];

const SORTS: { id: SearchSort; label: string }[] = [
  { id: "newest", label: "جدیدترین" },
  { id: "oldest", label: "قدیمی‌ترین" },
  { id: "amount-desc", label: "بیشترین مبلغ" },
  { id: "amount-asc", label: "کمترین مبلغ" },
  { id: "alpha", label: "الفبا" },
];

function jumpTo(anchor: string) {
  const el = document.getElementById(anchor);
  if (!el) return;
  let node: HTMLElement | null = el;
  while (node) {
    if (node.tagName === "DETAILS") (node as HTMLDetailsElement).open = true;
    node = node.parentElement;
  }
  el.scrollIntoView({ behavior: "smooth", block: "start" });
}

export function SearchPanel({ board }: { board: Board }) {
  const [query, setQuery] = useState("");
  const [type, setType] = useState<(typeof TYPES)[number]["id"]>("all");
  const [memberId, setMemberId] = useState("all");
  const [sort, setSort] = useState<SearchSort>("newest");
  const docs = useMemo(() => buildSearchDocs(board), [board]);
  const active = query.trim().length > 0 || type !== "all" || memberId !== "all";
  const hits = useMemo(
    () => (active ? searchDocs(docs, query, type, memberId, sort) : []),
    [active, docs, query, type, memberId, sort],
  );
  const tags = useMemo(() => {
    const set = new Set<string>();
    for (const doc of docs) for (const tag of doc.tags) set.add(tag);
    return [...set];
  }, [docs]);

  return (
    <div id="tag-search" className="space-y-3">
      <input
        className="field"
        value={query}
        placeholder="جستجو یا #پول-تو-جیبی"
        onChange={(e) => setQuery(e.target.value)}
        aria-label="جستجو"
      />
      <div className="flex gap-2 overflow-x-auto pb-1">
        {TYPES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`press h-9 shrink-0 rounded-full px-3 text-xs ${type === item.id ? "bg-accent text-accent-fg" : "border border-line text-muted"}`}
            onClick={() => setType(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <select className="field" value={memberId} aria-label="فیلتر عضو" onChange={(e) => setMemberId(e.target.value)}>
          <option value="all">همه اعضا</option>
          {board.members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.title}
            </option>
          ))}
        </select>
        <select className="field" value={sort} aria-label="مرتب‌سازی" onChange={(e) => setSort(e.target.value as SearchSort)}>
          {SORTS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {tags.map((tag) => (
          <button
            key={tag}
            type="button"
            className="press h-8 shrink-0 rounded-full border border-line px-2.5 text-xs text-muted"
            onClick={() => setQuery(`#${tag}`)}
          >
            #{tag}
          </button>
        ))}
      </div>
      {active ? (
        hits.length === 0 ? (
          <p className="text-sm text-muted">چیزی با این فیلتر پیدا نشد.</p>
        ) : (
          <ul className="space-y-2">
            {hits.map((hit) => (
              <li key={hit.id}>
                <button
                  type="button"
                  className="press w-full rounded-md border border-line px-3 py-2 text-start"
                  onClick={() => jumpTo(hit.anchor)}
                >
                  <span className="block text-sm font-medium">{hit.title}</span>
                  <span className="mt-0.5 block text-xs text-faint">
                    {hit.tags.map((tag) => `#${tag}`).join("  ")}
                    {hit.detail ? ` · ${hit.detail}` : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )
      ) : (
        <p className="text-xs leading-5 text-faint">هشتگ را بزنید تا همان بخش باز شود. قسط‌های خصوصی در نتیجهٔ جستجوی بقیه نمی‌آیند.</p>
      )}
    </div>
  );
}

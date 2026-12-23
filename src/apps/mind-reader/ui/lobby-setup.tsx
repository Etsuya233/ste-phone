import { Button, TextField } from "../../../frontend/foundation/foundation.tsx";
import { useLayoutEffect, useRef, useState } from "react";
import { categories, type Category, type GamePerson } from "../game-records.ts";
import { GameAvatar, SealedLetter } from "./game-art.tsx";

export function PartnerPicker({
  playerId,
  setPlayerId,
  active,
  partners,
  people,
  selected,
  onSelect,
}: {
  people: readonly GamePerson[];
  playerId: string;
  setPlayerId: (id: string) => void;
  active: boolean;
  partners: readonly GamePerson[];
  selected: GamePerson;
  onSelect: (id: string) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const player = people.find((p) => p.id === playerId) ?? people[0];
  useLayoutEffect(() => {
    if (!active) {
      return;
    }
    const list = row.current!;
    const choice = list.querySelector<HTMLButtonElement>('[aria-pressed="true"]')!;
    if (
      choice.offsetLeft < list.scrollLeft ||
      choice.offsetLeft + choice.offsetWidth > list.scrollLeft + list.clientWidth
    ) {
      list.scrollLeft = choice.offsetLeft - (list.clientWidth - choice.offsetWidth) / 2;
    }
  }, [selected.id, active, playerId]);
  return (
    <section className="games-casting" aria-label="选择搭档">
      <div className="games-partners" ref={row} role="group" aria-label="邀请搭档">
        {partners.map((p) => (
          <button
            type="button"
            key={p.id}
            title={p.name}
            aria-pressed={p.id === selected.id}
            onClick={() => onSelect(p.id)}
          >
            <span className="games-partner-ring">
              <span className="games-partner-halo" aria-hidden="true" />
              <span className="games-partner-avatar">
                <GameAvatar person={p} />
              </span>
            </span>
            <span className="games-partner-name">{p.name}</span>
          </button>
        ))}
      </div>
      {player && (
        <label className="games-me-pill">
          <span>
            由 <b>{player.name}</b> 藏起秘密
          </span>
          <span className="games-me-swap" aria-hidden="true">
            ⇄
          </span>
          <select
            aria-label="我的身份"
            value={playerId}
            onChange={(e) => setPlayerId(e.target.value)}
          >
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
    </section>
  );
}

export function CategoryDeck({
  category,
  onSelect,
}: {
  category: Category;
  onSelect: (category: Category) => void;
}) {
  return (
    <div className="games-decks" role="group" aria-label="题目范围">
      {categories.map((item) => (
        <button
          type="button"
          key={item}
          className="games-deck"
          aria-pressed={item === category}
          onClick={() => onSelect(item)}
        >
          <span className="games-deck-mark" aria-hidden="true">
            <DeckMark category={item} />
          </span>
          <strong>{item}</strong>
        </button>
      ))}
    </div>
  );
}

function DeckMark({ category }: { category: Category }) {
  switch (category) {
    case "不限范围":
      return (
        <svg viewBox="0 0 24 24">
          <path d="M12 2.8 14.6 9.4 21.2 12l-6.6 2.6L12 21.2l-2.6-6.6L2.8 12l6.6-2.6Z" />
        </svg>
      );
    case "现实人物":
      return (
        <svg viewBox="0 0 24 24">
          <circle cx="12" cy="8" r="3.6" />
          <path d="M5 20c.6-4 3.2-5.8 7-5.8s6.4 1.8 7 5.8" />
        </svg>
      );
    case "虚构人物":
      return (
        <svg viewBox="0 0 24 24">
          <path d="M19.2 14.4A8 8 0 1 1 9.6 4.8a6.4 6.4 0 0 0 9.6 9.6Z" />
        </svg>
      );
    case "我们的世界":
      return (
        <svg viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="4.8" />
          <ellipse cx="12" cy="12" rx="10" ry="3.8" transform="rotate(-20 12 12)" />
        </svg>
      );
  }
}

/** 封存答案收成一枚蜡封信封，点击后展开羊皮纸写入，避免首屏出现表单输入框。 */
export function SecretLetter({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const hasSecret = Boolean(value.trim());
  if (!open) {
    return (
      <button
        type="button"
        className="games-secret-charm"
        data-filled={hasSecret}
        onClick={() => setOpen(true)}
      >
        <SealedLetter className="games-secret-charm-art" />
        <span className="games-secret-charm-copy">
          <strong>{hasSecret ? "已封存心底答案" : "封存心底答案"}</strong>
          <small>{hasSecret ? "局终揭晓 · 点击修改" : "选填 · 搭档看不到"}</small>
        </span>
        <span className="games-secret-charm-action" aria-hidden="true">
          {hasSecret ? "✎" : "＋"}
        </span>
      </button>
    );
  }
  return (
    <form
      className="games-secret"
      onSubmit={(event) => {
        event.preventDefault();
        setOpen(false);
      }}
    >
      <TextField
        label="封存心底答案"
        leading={<SealedLetter opened className="games-secret-art" />}
        autoFocus
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="写下你的秘密…"
        aria-label="封存答案"
        accessory={
          <Button className="games-secret-done" type="submit">
            封好
          </Button>
        }
      />
      <small>本局结束后揭晓，搭档不会看到。</small>
    </form>
  );
}

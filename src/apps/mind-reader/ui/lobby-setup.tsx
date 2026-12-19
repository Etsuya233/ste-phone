import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { GroupedList, Switch } from "../../../frontend/foundation/foundation.tsx";
import { ModelRow } from "../../../frontend/games/model-row.tsx";
import { categories, type Category, type GamePerson } from "../game-records.ts";
import { GameAvatar, SealedLetter } from "./game-art.tsx";
import type { GamePageProps } from "./game-page.tsx";

/** 连接与剧情查询退到幕后。尚未选择连接时默认展开，选定后收起为一行道具摘要。 */
export function Backstage({ state, service }: Pick<GamePageProps, "state" | "service">) {
  const { connections, selected, override, defaultId } = state.models;
  const { preferences } = service;
  const storyTools = useSyncExternalStore(preferences.subscribe, preferences.mindReaderStoryTools);
  const [open, setOpen] = useState(!selected);
  const [error, setError] = useState("");
  const panelId = useId();
  const label = selected
    ? override
      ? selected.name
      : "默认 · " + selected.name
    : override || defaultId
      ? "所选连接已删除"
      : connections.length
        ? "未选择连接"
        : "请先添加连接";
  function changeTools(value: boolean) {
    try {
      preferences.setMindReaderStoryTools(value);
      setError("");
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  return (
    <div className="games-backstage" data-open={open}>
      <button
        type="button"
        className="games-backstage-head"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
      >
        <span className="games-backstage-mark" aria-hidden="true">
          ✦
        </span>
        <span className="games-backstage-copy">
          <strong>读心术 API</strong>
          <small>
            {label} · 剧情资料{storyTools ? "开启" : "关闭"}
          </small>
        </span>
        <span className="games-backstage-caret" aria-hidden="true">
          <svg viewBox="0 0 16 16">
            <path d="m4 6 4 4 4-4" />
          </svg>
        </span>
      </button>
      {open && (
        <div className="games-backstage-panel" id={panelId}>
          <div className="game-settings">
            <GroupedList>
              <ModelRow
                label="读心术 API"
                connections={connections}
                value={override}
                inherited={defaultId}
                onSelect={(id) => {
                  service.selectModel(id);
                  if (id) {
                    setOpen(false);
                  }
                }}
              />
              <Switch label="允许查询剧情资料" checked={storyTools} onCheckedChange={changeTools} />
            </GroupedList>
            {error && <p role="alert">{error}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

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
    <section className="games-setup-block">
      <div className="games-heading">
        <h3>邀请搭档</h3>
        <label className="games-me">
          <span>我是</span>
          <span className="games-me-select">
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
            <span className="games-me-caret" aria-hidden="true">
              ▾
            </span>
          </span>
        </label>
      </div>
      <div className="games-partners" ref={row} role="group" aria-label="邀请搭档">
        {partners.map((p) => (
          <button
            type="button"
            key={p.id}
            title={p.name}
            aria-pressed={p.id === selected.id}
            onClick={() => onSelect(p.id)}
          >
            <span className="games-partner-avatar">
              <GameAvatar person={p} />
            </span>
            <span className="games-partner-name">{p.name}</span>
            <span className="games-partner-tag">读心者</span>
          </button>
        ))}
      </div>
    </section>
  );
}

const deckNotes: Record<Category, string> = {
  不限范围: "任何答案",
  现实人物: "真实存在的人",
  虚构人物: "传说与故事",
  我们的世界: "只属于你们",
};

export function CategoryDeck({
  category,
  onSelect,
}: {
  category: Category;
  onSelect: (category: Category) => void;
}) {
  return (
    <section className="games-setup-block">
      <div className="games-heading">
        <h3>猜什么？</h3>
        <span className="games-heading-note">选一张命题牌</span>
      </div>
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
            <span className="games-deck-copy">
              <strong>{item}</strong>
              <small>{deckNotes[item]}</small>
            </span>
          </button>
        ))}
      </div>
    </section>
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

export function SecretLetter({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="games-secret">
      <SealedLetter className="games-secret-art" />
      <div className="games-secret-copy">
        <label htmlFor={id} className="games-secret-title">
          封存答案 <em>选填</em>
        </label>
        <input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="写下你心里的秘密…"
          aria-label="封存答案"
        />
        <small>本局结束后揭晓，搭档看不到。</small>
      </div>
    </div>
  );
}

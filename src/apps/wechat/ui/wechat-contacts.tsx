import { backAction } from "../../../frontend/foundation/back-action.ts";
import { useMemo, useRef, useState } from "react";
import {
  Button,
  EmptyState,
  GroupedList,
  ListCell,
  SearchField,
} from "../../../frontend/foundation/foundation.tsx";
import type { CharacterProfile } from "../../data-source/public.ts";
import { contactGroups } from "../contact-index.ts";
import { PersonAvatar } from "./wechat-page.tsx";

export function WechatContacts({
  people,
  accountId,
  query,
  onQuery,
  onOpen,
}: {
  people: readonly CharacterProfile[];
  accountId: string;
  query: string;
  onQuery(value: string): void;
  onOpen(id: string): void;
}) {
  const groups = useMemo(
    () =>
      contactGroups(
        people.filter((person) => person.id !== accountId),
        query,
      ),
    [people, accountId, query],
  );
  const [expanded, setExpanded] = useState(false);
  const index = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  function jump(letter: string) {
    setExpanded(false);
    // 等索引收起后再定位，避免按展开时的高度滚动。
    requestAnimationFrame(() => {
      const group = list.current?.querySelector<HTMLElement>(`[data-initial="${letter}"]`);
      group?.focus({ preventScroll: true });
      group?.scrollIntoView({ block: "start" });
    });
  }
  return (
    <div className="wechat-contacts" ref={list}>
      <div className="wechat-contact-tools">
        <SearchField
          className="wechat-search"
          label="搜索联系人"
          value={query}
          onChange={(value) => {
            setExpanded(false);
            onQuery(value);
          }}
        />
        <Button
          ref={index}
          aria-label="联系人字母索引"
          aria-expanded={expanded}
          disabled={!groups.size}
          onClick={() => setExpanded(!expanded)}
        >
          A–Z
        </Button>
      </div>
      {expanded && (
        <div
          className="wechat-contact-index"
          role="group"
          aria-label="按首字母定位"
          ref={backAction(
            {
              onClick: () => {
                setExpanded(false);
                index.current!.focus();
              },
            },
            "menu",
          )}
        >
          {[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ#"].map((letter) => (
            <Button key={letter} disabled={!groups.has(letter)} onClick={() => jump(letter)}>
              {letter}
            </Button>
          ))}
        </div>
      )}
      {Array.from(groups, ([letter, rows]) => (
        <div key={letter} data-initial={letter} tabIndex={-1}>
          <GroupedList title={letter}>
            {rows.map(({ person }) => (
              <ListCell
                key={person.id}
                leading={<PersonAvatar path={person.avatar?.imagePath} name={person.name} />}
                title={person.name}
                onClick={() => onOpen(person.id)}
              />
            ))}
          </GroupedList>
        </div>
      ))}
      {!groups.size && (
        <EmptyState title={query.trim() ? "没有匹配的联系人。" : "还没有其他人物。"} />
      )}
    </div>
  );
}

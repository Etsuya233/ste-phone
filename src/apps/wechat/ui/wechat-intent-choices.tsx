import { Checkbox } from "../../../frontend/foundation/checkbox.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";

export function WechatIntentChoices({
  title,
  description,
  choices,
  selected,
  busy,
  onChange,
}: {
  title: string;
  description: string;
  choices: readonly { id: string; name: string }[];
  selected: readonly string[];
  busy: boolean;
  onChange(ids: readonly string[]): void;
}) {
  const missing = selected.filter((id) => !choices.some((choice) => choice.id === id));
  return (
    <GroupedList title={title} description={description}>
      {choices.map((choice) => (
        <ListCell
          key={choice.id}
          title={
            <Checkbox
              checked={selected.includes(choice.id)}
              disabled={busy}
              onCheckedChange={(checked) =>
                onChange(
                  checked ? [...selected, choice.id] : selected.filter((id) => id !== choice.id),
                )
              }
            >
              <span>
                {choice.name}
                {choices.some((other) => other.id !== choice.id && other.name === choice.name) ? (
                  <small className="wechat-intent-choice-id">{choice.id}</small>
                ) : null}
              </span>
            </Checkbox>
          }
        />
      ))}
      {missing.map((id) => (
        <ListCell
          key={id}
          title={
            <Checkbox
              checked
              disabled={busy}
              onCheckedChange={() => onChange(selected.filter((personId) => personId !== id))}
            >
              已不在当前列表：{id}
            </Checkbox>
          }
        />
      ))}
    </GroupedList>
  );
}

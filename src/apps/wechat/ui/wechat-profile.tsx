import { useState } from "react";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { readProfileDetails, type ProfileField } from "../profile-fields.ts";
import { PersonAvatar } from "./wechat-page.tsx";

export function PersonIdentity({
  name,
  path,
  summary,
}: {
  name: string;
  path?: string;
  summary?: string;
}) {
  return (
    <div className="wechat-identity">
      <PersonAvatar name={name} path={path} />
      <div>
        <h2>{name}</h2>
        {summary && summary !== name && <p className="wechat-profile-preview">{summary}</p>}
      </div>
    </div>
  );
}

export function ProfileFields({ name, profileText }: { name: string; profileText: string }) {
  const fields = readProfileDetails(profileText, name);
  return fields.length ? (
    <GroupedList title="人物简介">
      {fields.map((field, index) => (
        <ProfileFieldRow key={`${field.label}-${index}`} field={field} />
      ))}
    </GroupedList>
  ) : null;
}

function ProfileFieldRow({ field }: { field: ProfileField }) {
  const [expanded, setExpanded] = useState(false);
  const layout = field.label.length > 3 ? "wechat-field wechat-field--stacked" : "wechat-field";
  const expandable = field.value.length > 72 || field.value.split("\n").length > 3;
  const content = (
    <>
      <span className="wechat-field-label">{field.label}</span>
      <span className="wechat-field-value">{field.value}</span>
      {expandable ? (
        <span className="wechat-field-toggle">{expanded ? "收起" : "展开"}</span>
      ) : null}
    </>
  );
  return expandable ? (
    <button
      type="button"
      className={layout}
      data-pressable
      aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}
    >
      {content}
    </button>
  ) : (
    <div className={layout}>{content}</div>
  );
}

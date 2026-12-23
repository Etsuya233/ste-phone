import { TextField } from "../../../frontend/foundation/text-field.tsx";
import { TextAreaField } from "../../../frontend/foundation/text-area-field.tsx";
import { Notice } from "../../../frontend/foundation/notice.tsx";
import { AppPage } from "../../../frontend/foundation/app-page.tsx";
import { useState } from "react";
import { useGallery } from "../../../frontend/images/gallery-context.ts";
import { useGalleryImages } from "../../../frontend/images/use-gallery-images.ts";
import {
  galleryImageKey,
  galleryImageReference,
  gallerySourceLabels,
  type GalleryImage,
} from "../../gallery/public.ts";
import { Alert } from "../../../frontend/foundation/alert.tsx";
import { Button } from "../../../frontend/foundation/button.tsx";
import { ImageGrid } from "../../../frontend/images/image-views.tsx";
import { ProfileAvatar } from "../../../frontend/images/profile-avatar.tsx";
import type { CharacterProfile } from "../background.ts";
import {
  characterTextFields,
  type CharacterAvatar,
  type CharacterChanges,
  type CharacterTextField,
} from "../character-overrides.ts";

const fieldNames = {
  name: "姓名",
  personality: "性格",
  background: "背景",
  current_status: "现状",
} as const;

export function CharacterEditor({
  person,
  active,
  onBack,
  onSave,
}: {
  person: CharacterProfile;
  active: boolean;
  onBack(): void;
  onSave(changes: CharacterChanges): Promise<void>;
}) {
  const [draft, setDraft] = useState<CharacterChanges>({});
  const [saving, setSaving] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [error, setError] = useState<string>();
  // 编辑过的字段即使改回原值，也要按用户保存的值覆盖来源。
  const changed = Object.keys(draft).length > 0;
  const avatar = draft.avatar === undefined ? person.avatar : draft.avatar;
  const name = draft.name ?? person.name;
  const fields = person.fields!.filter((item) =>
    characterTextFields.some((key) => key === item.key),
  );

  async function save() {
    setSaving(true);
    setError(undefined);
    try {
      await onSave(draft);
      onBack();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="data-app">
      <AppPage
        className="data-page"
        inert={discard}
        title="编辑人物"
        back={{
          label: "详情",
          disabled: saving,
          onClick: () => {
            if (saving) {
              return;
            }
            if (changed) {
              setDiscard(true);
            } else {
              onBack();
            }
          },
        }}
        actions={{
          label: "人物操作",
          items: [
            {
              label: saving ? "保存中…" : "保存",
              icon: "save",
              busy: saving,
              disabled: !changed || saving || !name.trim(),
              onClick: () => void save(),
            },
          ],
        }}
      >
        <div className="data-character-editor">
          <CharacterAvatarField
            avatar={avatar}
            name={name}
            disabled={saving}
            onChange={(value) => setDraft({ ...draft, avatar: value })}
          />
          {error ? <Notice tone="error">{error}</Notice> : null}
          {fields.map(({ key: fieldKey, value }) => {
            const key = fieldKey as CharacterTextField;
            return (
              <CharacterField
                key={key}
                field={key}
                value={draft[key] ?? value ?? ""}
                overridden={person.overriddenFields?.includes(key) ?? false}
                restoring={draft[key] === null}
                disabled={saving}
                onChange={(value) => setDraft({ ...draft, [key]: value })}
                onCancelRestore={() =>
                  setDraft((current) => {
                    const next = { ...current };
                    delete next[key];
                    return next;
                  })
                }
              />
            );
          })}
        </div>
      </AppPage>
      {discard ? (
        <Alert
          title="舍弃人物资料修改？"
          active={active}
          onDismiss={() => setDiscard(false)}
          actions={[
            { label: "继续编辑", onClick: () => setDiscard(false) },
            { label: "舍弃", destructive: true, onClick: onBack },
          ]}
        >
          尚未保存的修改会丢失。
        </Alert>
      ) : null}
    </div>
  );
}

function CharacterAvatarField({
  avatar,
  name,
  disabled,
  onChange,
}: {
  avatar: CharacterAvatar | null | undefined;
  name: string;
  disabled: boolean;
  onChange(value: CharacterAvatar | null): void;
}) {
  const [choosing, setChoosing] = useState(false);
  return (
    <>
      <div className="data-character-actions">
        <ProfileAvatar className="data-character-avatar" path={avatar?.imagePath}>
          {name.slice(0, 1)}
        </ProfileAvatar>
        <Button disabled={disabled} onClick={() => setChoosing(!choosing)}>
          {choosing ? "关闭图库" : "选择头像"}
        </Button>
        {avatar ? (
          <Button disabled={disabled} onClick={() => onChange(null)}>
            清除头像
          </Button>
        ) : null}
      </div>
      {choosing ? (
        <CharacterGallery
          selectedKey={avatar ? galleryImageKey(avatar) : undefined}
          onChoose={(image) => {
            onChange(galleryImageReference(image));
            setChoosing(false);
          }}
          disabled={disabled}
        />
      ) : null}
    </>
  );
}

function CharacterField({
  field,
  value,
  overridden,
  restoring,
  disabled,
  onChange,
  onCancelRestore,
}: {
  field: CharacterTextField;
  value: string;
  overridden: boolean;
  restoring: boolean;
  disabled: boolean;
  onChange(value: string | null): void;
  onCancelRestore(): void;
}) {
  const input = {
    disabled: disabled || restoring,
    value,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      onChange(event.target.value),
  };
  return (
    <div className="data-character-field">
      {field === "name" ? (
        <TextField
          label={fieldNames[field]}
          {...input}
          required
          error={value.trim() ? undefined : "请填写姓名"}
        />
      ) : (
        <TextAreaField label={fieldNames[field]} {...input} rows={3} />
      )}
      {restoring ? (
        <div className="data-character-actions">
          <span>保存后使用当前来源值</span>
          <Button disabled={disabled} onClick={onCancelRestore}>
            取消恢复
          </Button>
        </div>
      ) : overridden ? (
        <div className="data-character-actions">
          <span>已覆写</span>
          <Button disabled={disabled} onClick={() => onChange(null)}>
            恢复来源
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function CharacterGallery({
  selectedKey,
  onChoose,
  disabled,
}: {
  selectedKey?: string;
  onChoose(image: GalleryImage): void;
  disabled: boolean;
}) {
  const { images, errors, loading, ready } = useGalleryImages(useGallery(), true);
  return (
    <div inert={disabled}>
      {loading ? <p role="status">正在读取图库…</p> : null}
      {errors.map(({ source, message }) => (
        <Notice tone="error" key={source}>
          {gallerySourceLabels[source]}：{message}
        </Notice>
      ))}
      {ready && (images.length > 0 || errors.length === 0) ? (
        <ImageGrid
          images={images}
          selectedKey={selectedKey}
          onOpen={onChoose}
          empty="图库还没有图片。"
        />
      ) : null}
    </div>
  );
}

import { TextAreaField } from "../../../frontend/foundation/text-area-field.tsx";
import { useEffect, useState } from "react";
import { Alert } from "../../../frontend/foundation/alert.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import { Button } from "../../../frontend/foundation/button.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import type { WechatPageProps } from "./wechat-page.tsx";

type SaveState = { status: "editing" | "saving" | "saved" } | { status: "error"; message: string };

export function WechatReplyGuidance({
  wechat,
  state,
  navigation,
  id,
  active,
}: WechatPageProps & { id: string; active: boolean }) {
  const person = state.people.find((item) => item.id === id);
  const saved = state.data.replyGuidance?.[state.scopeId!]?.[id] ?? "";
  // 草稿属于当前聊天、帐号导航栈中的人物页，Home 和关闭手机保留，出栈或换聊天销毁。
  const [draft, setDraft] = useState(saved);
  const [save, setSave] = useState<SaveState>({ status: "editing" });
  const [discard, setDiscard] = useState(false);
  const saving = save.status === "saving";
  const dirty = draft.trim() !== saved;

  useEffect(() => {
    // 保存完成时若在后台，回到该页后再返回资料页，避免后台导航或抢焦点。
    if (active && save.status === "saved") {
      navigation.pop();
    }
  }, [active, save.status, navigation]);

  async function saveGuidance() {
    setDiscard(false);
    setSave({ status: "saving" });
    try {
      await wechat.saveReplyGuidance(id, draft);
      setSave({ status: "saved" });
    } catch (error) {
      // 保存失败保留完整草稿，可继续编辑或重试。
      setSave({ status: "error", message: (error as Error).message });
    }
  }

  function requestBack() {
    if (saving) {
      return;
    }
    if (dirty) {
      setDiscard(true);
    } else {
      navigation.pop();
    }
  }

  return (
    <>
      <Page
        className="wechat-guidance-page"
        inert={discard}
        navBar={
          <NavBar
            title="回复指导"
            back={{ label: "资料", onClick: requestBack }}
            right={
              <Button
                disabled={!person || !dirty || saving || save.status === "saved"}
                onClick={() => void saveGuidance()}
              >
                {saving ? "保存中" : "保存"}
              </Button>
            }
          />
        }
      >
        <GroupedList
          title={person ? `${person.name}的回复风格` : "人物不可用"}
          description="下次 AI 回复时生效。清空并保存可重置。"
        >
          <TextAreaField
            aria-label="回复指导"

            rows={8}
            value={draft}
            disabled={!person || saving || save.status === "saved"}
            placeholder="例如，回复简短一些，偶尔用表情。"
            onChange={(event) => {
              setDraft(event.target.value);
              setSave({ status: "editing" });
            }}
          />
        </GroupedList>
        {save.status === "error" ? (
          <p className="wechat-notice" role="alert">
            {save.message}
          </p>
        ) : null}
      </Page>
      {discard && (
        <Alert
          active={active}
          title="舍弃修改？"
          onDismiss={() => setDiscard(false)}
          actions={[
            { label: "继续编辑", onClick: () => setDiscard(false) },
            { label: "舍弃修改", onClick: navigation.pop },
          ]}
        >
          回复指导尚未保存。
        </Alert>
      )}
    </>
  );
}

import { Alert, AppPage } from "../../../frontend/foundation/foundation.tsx";
import { momentDraftIssue, type MomentDraft } from "../wechat-moments.ts";
import { useMomentCompose, type MomentComposeProps } from "./use-wechat-moment-compose.ts";
import { momentWritingReason } from "./wechat-moment-content.tsx";
import { MomentComposeForm } from "./wechat-moment-compose-form.tsx";
import { MomentComposeMedia } from "./wechat-moment-compose-media.tsx";

export function WechatMomentCompose(
  props: MomentComposeProps & { onRewrite?(draft: MomentDraft): void },
) {
  const { state, scopeId, active } = props;
  const editor = useMomentCompose(props);
  const reason = momentWritingReason(state, scopeId);
  const locked = editor.status !== "editing" || editor.imageBusy;
  const issue = momentDraftIssue(editor.draft);
  const editingMedia = editor.editingMedia;
  return (
    <>
      <div className="wechat-moment-page" inert={editor.discard}>
        {editingMedia === null ? (
          <AppPage
            title="发布动态"
            back={{ label: "返回", onClick: editor.back }}
            actions={{
              label: "动态操作",
              items: [
                {
                  label: editor.status === "saving" ? "保存中" : "发布",
                  icon: "send",
                  className: "wechat-moment-primary",
                  disabled: locked || !!reason || !!issue,
                  onClick: () => void editor.publish(),
                },
              ],
            }}
          >
            <MomentComposeForm
              editor={editor}
              state={state}
              reason={reason}
              locked={locked}
              issue={issue}
              onRewrite={props.onRewrite}
            />
          </AppPage>
        ) : (
          <AppPage
            title={`${editor.draft.media[editingMedia]!.type === "image" ? "图片" : "视频"} ${editingMedia + 1}`}
            back={{ label: "返回", onClick: editor.closeMedia }}
            actions={{
              label: "媒体操作",
              items: [{ label: "完成", icon: "done", onClick: editor.closeMedia }],
            }}
          >
            <MomentComposeMedia editor={editor} index={editingMedia} />
          </AppPage>
        )}
      </div>
      {editor.discard ? (
        <Alert
          active={active}
          title="舍弃动态？"
          onDismiss={() => editor.setDiscard(false)}
          actions={[
            { label: "继续编辑", onClick: () => editor.setDiscard(false) },
            { label: "舍弃", onClick: editor.discardDraft },
          ]}
        >
          尚未发布的内容将被舍弃。
        </Alert>
      ) : null}
    </>
  );
}

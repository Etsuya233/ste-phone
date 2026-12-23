import { TextAreaField } from "../../../frontend/foundation/text-area-field.tsx";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../../frontend/foundation/button.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import type { WechatSnapshot } from "../wechat.ts";
import type { WechatPageProps } from "./wechat-page.tsx";
import { momentWritingReason } from "./wechat-moment-content.tsx";
import { MomentGenerationPage, MomentPersonList } from "./wechat-moment-generation.tsx";

export function WechatMomentParticipants({
  wechat,
  state,
  navigation,
  scopeId,
  id,
  active,
  onInteracted,
}: WechatPageProps & {
  scopeId: string;
  id: string;
  active: boolean;
  onInteracted(ids: readonly string[]): void;
}) {
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [userDirection, setUserDirection] = useState("");
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);
  const candidates = state.people.filter((person) => person.id !== state.data.account?.id);
  const reason = momentWritingReason(state, scopeId);
  useEffect(() => {
    // 返回详情只由本页这次生成的成功结果触发；后台完成时等待页面重新进入前台。
    if (active && complete) {
      navigation.pop();
    }
  }, [active, complete, navigation]);
  async function generate() {
    setError(null);
    const current = ++request.current;
    const before = commentsOf(wechat.getSnapshot(), scopeId, id).length;
    try {
      await wechat.moments.generateInteraction(id, selected, userDirection);
      const snapshot = wechat.getSnapshot();
      // 停止后可立即重试，迟到的旧请求不能消费下一次生成的结果。
      if (current === request.current && snapshot.momentGeneration.status === "complete") {
        const added = commentsOf(snapshot, scopeId, id).slice(before);
        if (added.length) {
          // 详情页会定位并标出新增评论，只为无人回应的批次保留全局提示。
          wechat.moments.generation.dismiss();
        }
        onInteracted(added.map((comment) => comment.id));
        setComplete(true);
      }
    } catch (error) {
      if (current === request.current) {
        setError((error as Error).message);
      }
    }
  }
  const generating =
    state.momentGeneration.status === "running" || state.momentGeneration.status === "saving";
  return (
    <MomentGenerationPage
      active={active}
      wechat={wechat}
      state={state}
      title="AI 评论"
      right={
        selected.length > 0 && (
          <Button aria-label="清空选择" disabled={!!reason} onClick={() => setSelected([])}>
            清空
          </Button>
        )
      }
      action="生成并发布"
      disabled={!!reason || complete || !candidates.length}
      onReturn={navigation.pop}
      onGenerate={() => void generate()}
    >
      {!generating && reason && <p className="wechat-notice">{reason}</p>}
      {error && (
        <p className="wechat-notice" role="alert">
          {error}
        </p>
      )}
      {candidates.length ? (
        <MomentPersonList
          people={candidates}
          selected={selected}
          disabled={!!reason}
          onChoose={(personId) =>
            setSelected((current) =>
              current.includes(personId)
                ? current.filter((item) => item !== personId)
                : [...current, personId],
            )
          }
        />
      ) : (
        <p className="wechat-notice">没有可参与互动的其他人物。</p>
      )}
      <GroupedList title="评论指引（选填）">
        <TextAreaField
          rows={3}
          aria-label="本次指引"
          value={userDirection}
          disabled={!!reason}
          placeholder="例如，聊聊照片里的猫"
          onChange={(event) => setUserDirection(event.target.value)}
        />
      </GroupedList>
    </MomentGenerationPage>
  );
}

function commentsOf(snapshot: WechatSnapshot, scopeId: string, id: string) {
  return snapshot.data.moments?.[scopeId]?.find((moment) => moment.id === id)?.comments ?? [];
}

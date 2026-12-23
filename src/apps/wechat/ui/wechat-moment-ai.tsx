import { TextAreaField } from "../../../frontend/foundation/text-area-field.tsx";
import { useEffect, useState } from "react";
import { Page } from "../../../frontend/foundation/page.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import { Button } from "../../../frontend/foundation/button.tsx";
import { PersonAvatar, type WechatPageProps } from "./wechat-page.tsx";
import { readProfileSummary } from "../profile-fields.ts";
import type { MomentDraft } from "../wechat-moments.ts";
import { WechatMomentCompose } from "./wechat-moment-compose.tsx";
import { momentWritingReason } from "./wechat-moment-content.tsx";
import { MomentGenerationPage, MomentPersonList } from "./wechat-moment-generation.tsx";

type AiPostStep =
  | { page: "choose" }
  | { page: "edit"; draft: MomentDraft }
  | { page: "rewrite"; original: MomentDraft }
  | { page: "review"; original: MomentDraft; candidate: MomentDraft };

export function WechatMomentAiAuthor(
  props: WechatPageProps & { scopeId: string; active: boolean; onPublished(): void },
) {
  const { wechat, state, navigation, scopeId } = props;
  const [step, setStep] = useState<AiPostStep>({ page: "choose" });
  const [authorId, setAuthorId] = useState<string | null>(null);
  const [userDirection, setUserDirection] = useState("");
  const [error, setError] = useState<string | null>(null);
  const reason = momentWritingReason(state, scopeId);
  const author = state.people.find((person) => person.id === authorId);
  async function generate(id: string) {
    setError(null);
    try {
      const result = await wechat.moments.generatePost(id, userDirection);
      // 编辑页或新稿预览已展示结果，不让完成提示继续占用下一页的编辑空间。
      wechat.moments.generation.dismiss();
      // 第二次生成先给出候选稿，用户确认前保留手动修改和已选配图。
      setStep(
        step.page === "rewrite"
          ? { page: "review", original: step.original, candidate: result }
          : { page: "edit", draft: result },
      );
    } catch (cause) {
      // 模型调用错误由全局任务栏展示，只有启动前的校验错误留在页面。
      if (
        (cause as Error).name !== "AbortError" &&
        wechat.getSnapshot().momentGeneration.status !== "error"
      ) {
        setError((cause as Error).message);
      }
    }
  }
  if (step.page === "edit") {
    return (
      <WechatMomentCompose
        {...props}
        initialDraft={step.draft}
        onRewrite={(original) => {
          setAuthorId(original.author.id);
          setStep({ page: "rewrite", original });
        }}
      />
    );
  }
  if (step.page === "review") {
    return (
      <MomentDraftReview
        draft={step.candidate}
        onKeep={() => setStep({ page: "edit", draft: step.original })}
        onReplace={() => setStep({ page: "edit", draft: step.candidate })}
      />
    );
  }
  return (
    <MomentGenerationPage
      key={author?.id}
      active={props.active}
      wechat={wechat}
      state={state}
      title={!author ? "选择发布人" : step.page === "rewrite" ? "再写一版" : "AI 生成动态"}
      action={author ? "生成草稿" : undefined}
      disabled={!!reason || !author}
      onGenerate={() => author && void generate(author.id)}
      onReturn={
        step.page === "rewrite"
          ? () => setStep({ page: "edit", draft: step.original })
          : navigation.pop
      }
    >
      {state.momentGeneration.status !== "running" && reason && (
        <p className="wechat-notice">{reason}</p>
      )}
      {error && (
        <p className="wechat-notice" role="alert">
          {error}
        </p>
      )}
      {author ? (
        <div className="wechat-moment-editor">
          <div className="wechat-moment-author-line">
            <PersonAvatar path={author.avatar?.imagePath} name={author.name} />
            <span>
              <strong>{author.name}</strong>
              <small>{readProfileSummary(author.profileText)}</small>
            </span>
            <Button disabled={!!reason} onClick={() => setAuthorId(null)}>
              更换
            </Button>
          </div>
          <TextAreaField
            label="本次指引（选填）"
            rows={4}
            value={userDirection}
            disabled={!!reason}
            placeholder="例如分享逛街日常，语气轻松，附两张图片的描述"
            onChange={(event) => setUserDirection(event.target.value)}
          />
          <p className="wechat-notice">
            {step.page === "rewrite"
              ? "预览新稿后再决定是否替换原稿。"
              : "草稿可编辑，确认发布后才会出现在朋友圈。"}
            图片只生成描述，可在草稿里配图。
          </p>
        </div>
      ) : (
        <MomentPersonList people={state.people} disabled={!!reason} onChoose={setAuthorId} />
      )}
    </MomentGenerationPage>
  );
}

function MomentDraftReview({
  draft,
  onKeep,
  onReplace,
}: {
  draft: MomentDraft;
  onKeep(): void;
  onReplace(): void;
}) {
  return (
    <Page
      navBar={
        <NavBar
          title="预览新稿"
          back={{ label: "原稿", onClick: onKeep }}
          right={
            <Button variant="filled" onClick={onReplace}>
              使用新稿
            </Button>
          }
        />
      }
    >
      <div className="wechat-moment-editor">
        <p className="wechat-notice">返回保留原稿。使用新稿会替换正文和配图，仍需手动发布。</p>
        <strong>{draft.author.name}</strong>
        <div className="wechat-moment-text">{draft.text}</div>
        {draft.media.map((item, index) => (
          <div className="wechat-moment-placeholder" key={index}>
            <span>
              {item.type === "image" ? "图片" : "视频"} {index + 1} · 仅描述
            </span>
            <div>{item.description}</div>
          </div>
        ))}
      </div>
    </Page>
  );
}

const momentRunningText = {
  post: "正在生成动态草稿…",
  image: "正在生成图片…",
  "image-prompt": "正在完善绘图提示词…",
  interaction: "正在生成评论，完成后将直接发布…",
};

/** 完成提示在前台短暂停留，错误由用户确认。保存期间不可停止。 */
export function MomentGenerationNotice({
  wechat,
  state,
  active,
}: Pick<WechatPageProps, "wechat" | "state"> & { active: boolean }) {
  const generation = state.momentGeneration;
  useEffect(() => {
    if (!active || generation.status !== "complete") {
      return;
    }
    const timer = window.setTimeout(() => {
      if (wechat.getSnapshot().momentGeneration === generation) {
        wechat.moments.generation.dismiss();
      }
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [active, generation, wechat]);
  if (generation.status === "idle") {
    return null;
  }
  return (
    <div
      className="wechat-moment-generation"
      role={generation.status === "error" ? "alert" : "status"}
    >
      <span>
        {"message" in generation
          ? generation.message
          : generation.status === "saving"
            ? "正在保存朋友圈…"
            : momentRunningText[generation.kind]}
      </span>
      {generation.status === "running" && (
        <Button onClick={() => wechat.moments.generation.cancel()}>停止</Button>
      )}
      {generation.status === "error" && (
        <Button onClick={wechat.moments.generation.dismiss}>好</Button>
      )}
    </div>
  );
}

import { MomentPhoto } from "./wechat-moment-photos.tsx";
import { Button } from "../../../frontend/foundation/button.tsx";
import type { MomentComment, WechatMoment } from "../wechat-moments.ts";
import { formatWechatMomentFullTime } from "../wechat-time.ts";
import type { WechatPerson, WechatSnapshot } from "../wechat.ts";
import { PersonAvatar, type WechatPageProps } from "./wechat-page.tsx";

export function momentWritingReason(state: WechatSnapshot, scopeId: string): string | null {
  if (state.loading) {
    return "正在载入朋友圈…";
  }
  if (state.error) {
    return `人物资料加载失败：${state.error}`;
  }
  if (state.scopeId !== scopeId) {
    return "正在查看历史资料的朋友圈，仅可阅读。";
  }
  if (
    !state.data.account ||
    state.data.account.scopeId !== scopeId ||
    !state.people.some((person) => person.id === state.data.account!.id)
  ) {
    return "请先选择当前资料中的微信帐号。";
  }
  if (
    state.writeBusy ||
    state.chatMediaBusy ||
    ["running", "saving"].includes(state.momentGeneration.status) ||
    state.barrierSaving ||
    ["sending", "running", "saving"].includes(state.reply.status)
  ) {
    return "请等待当前生成或保存完成。";
  }
  return null;
}

export function MomentAuthor({
  author,
  state,
  navigation,
}: { author: WechatPerson } & Pick<WechatPageProps, "state" | "navigation">) {
  const person =
    state.scopeId === author.scopeId
      ? state.people.find((item) => item.id === author.id)
      : undefined;
  const name = person?.name ?? author.name;
  return person ? (
    <button
      type="button"
      className="wechat-moment-author"
      onClick={() => navigation.push({ page: "person", id: person.id })}
    >
      <PersonAvatar path={person?.avatar?.imagePath} name={name} />
      <strong>{name}</strong>
    </button>
  ) : (
    <span className="wechat-moment-author">
      <PersonAvatar name={name} />
      <strong>{name}</strong>
    </span>
  );
}

type ContentActions =
  { onOpen(): void; onImage?: never } | { onOpen?: never; onImage(index: number): void };

export function MomentContentView({
  moment,
  navigation,
  onOpen,
  onImage,
}: { moment: WechatMoment } & Pick<WechatPageProps, "navigation"> & ContentActions) {
  const layout =
    moment.media.length === 1
      ? "single"
      : moment.media.length === 2 || moment.media.length === 4
        ? "two"
        : "grid";
  const fullTime = formatWechatMomentFullTime(moment.createdAt);
  return (
    <div className={`wechat-moment-content ${onOpen ? "wechat-moment-content--compact" : ""}`}>
      {moment.text &&
        (onOpen ? (
          <button
            type="button"
            className="wechat-moment-open"
            aria-label={`查看动态：${moment.text}`}
            onClick={onOpen}
          >
            <span className="wechat-moment-text">{moment.text}</span>
          </button>
        ) : (
          <p className="wechat-moment-text">{moment.text}</p>
        ))}
      {moment.media.length ? (
        <div className={`wechat-moment-media ${onOpen ? `wechat-moment-media--${layout}` : ""}`}>
          {moment.media.map((item, index) => (
            <MomentAttachment
              key={index}
              item={item}
              index={index}
              total={moment.media.length}
              onOpen={onOpen}
              onView={() => navigation.push({ page: "moment-photos", media: moment.media, index })}
              onEdit={onImage && (() => onImage(index))}
            />
          ))}
        </div>
      ) : null}
      {!onOpen ? (
        <time dateTime={moment.createdAt} title={fullTime}>
          {fullTime}
        </time>
      ) : null}
    </div>
  );
}

function MomentAttachment({
  item,
  index,
  total,
  onOpen,
  onView,
  onEdit,
}: {
  item: WechatMoment["media"][number];
  index: number;
  total: number;
  onOpen?: () => void;
  onView(): void;
  onEdit?: () => void;
}) {
  if (item.type === "image" && item.image) {
    const path = item.image.imagePath;
    return (
      <div className="wechat-moment-placeholder wechat-moment-placeholder--photo">
        <button
          className="wechat-moment-image-open"
          type="button"
          onClick={onView}
          aria-label={`查看原图 ${index + 1}：${item.description}`}
        >
          <MomentPhoto
            key={path}
            imagePath={path}
            description={item.description}
            mode={onOpen ? "preview" : "detail"}
          />
        </button>
        {onEdit ? (
          <div className="wechat-moment-photo-info">
            <p>{item.description}</p>
            <Button aria-label={`编辑或更换图片 ${index + 1}`} onClick={onEdit}>
              编辑或换图
            </Button>
          </div>
        ) : null}
      </div>
    );
  }
  const label = item.type === "video" ? "视频" : `图片 ${index + 1}/${total}`;
  const action = item.type === "image" ? onEdit : undefined;
  const placeholder = "wechat-moment-placeholder wechat-moment-placeholder--text";
  const content = (
    <>
      <span>{label}</span>
      <span className="wechat-moment-description">{item.description}</span>
      {action ? <span className="wechat-moment-add-photo">添加配图</span> : null}
    </>
  );
  return onOpen || action ? (
    <button className={placeholder} type="button" onClick={onOpen ?? action}>
      {content}
    </button>
  ) : (
    <div className={placeholder}>{content}</div>
  );
}

export function MomentCommentView({
  comment,
  moment,
  state,
  onReply,
  onDelete,
}: {
  comment: MomentComment;
  moment: WechatMoment;
  state: WechatSnapshot;
  onReply?: () => void;
  onDelete?: () => void;
}) {
  const name = (person: WechatPerson) =>
    state.scopeId === person.scopeId
      ? (state.people.find((item) => item.id === person.id)?.name ?? person.name)
      : person.name;
  const deleted =
    comment.replyTo && !moment.comments.some((item) => item.id === comment.replyTo!.commentId);
  return (
    <div className="wechat-moment-comment" data-comment-id={comment.id}>
      <div className="wechat-moment-comment-head">
        <p className="wechat-moment-comment-meta">
          <strong>{name(comment.author)}</strong>
          {comment.replyTo ? (
            <span className="wechat-moment-reply-context">
              {" "}
              回复 <strong>{name(comment.replyTo.author)}</strong>
              {deleted ? <span className="wechat-moment-reply-deleted">原评论已删除</span> : null}
            </span>
          ) : null}
        </p>
        {onReply || onDelete ? (
          <div className="wechat-moment-comment-actions">
            {onReply ? <Button onClick={onReply}>回复</Button> : null}
            {onDelete ? (
              <Button className="wechat-moment-delete" onClick={onDelete}>
                删除
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      <p className="wechat-moment-comment-text">{comment.text}</p>
    </div>
  );
}

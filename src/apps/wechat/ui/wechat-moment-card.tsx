import { Button } from "../../../frontend/foundation/button.tsx";
import type { WechatMoment } from "../wechat-moments.ts";
import type { WechatSnapshot } from "../wechat.ts";
import { formatWechatMomentFullTime, formatWechatMomentTime } from "../wechat-time.ts";
import type { WechatPageProps } from "./wechat-page.tsx";
import { MomentAuthor, MomentCommentView, MomentContentView } from "./wechat-moment-content.tsx";

/** 信息流卡片只消费已保存动态；正文、媒体和时间对齐作者名下，评论面板收在操作行之后。 */
export function MomentCard({
  moment,
  showAuthor,
  state,
  navigation,
  onOpen,
  onComment,
}: {
  moment: WechatMoment;
  showAuthor: boolean;
  state: WechatSnapshot;
  navigation: WechatPageProps["navigation"];
  onOpen(): void;
  onComment(): void;
}) {
  const comments = moment.comments.slice(-3);
  return (
    <article className="wechat-moment">
      {showAuthor && <MomentAuthor author={moment.author} state={state} navigation={navigation} />}
      <MomentContentView moment={moment} navigation={navigation} onOpen={onOpen} />
      <div className="wechat-moment-meta-row">
        {/* 纯图片动态点图看原图，时间仍可进入详情编辑配图。 */}
        <Button
          className="wechat-moment-time"
          onClick={onOpen}
          aria-label={`动态详情，${formatWechatMomentFullTime(moment.createdAt)}`}
        >
          <time dateTime={moment.createdAt}>
            {formatWechatMomentTime(moment.createdAt, new Date())}
          </time>
        </Button>
        <Button
          className="wechat-moment-more"
          aria-label={
            moment.comments.length
              ? `查看全部 ${moment.comments.length} 条评论`
              : "查看动态并发表评论"
          }
          onClick={onComment}
        >
          {moment.comments.length ? `评论 ${moment.comments.length}` : "评论"}
        </Button>
      </div>
      {comments.length ? (
        <div className="wechat-moment-comment-panel">
          {comments.map((comment) => (
            <MomentCommentView key={comment.id} moment={moment} comment={comment} state={state} />
          ))}
        </div>
      ) : null}
    </article>
  );
}

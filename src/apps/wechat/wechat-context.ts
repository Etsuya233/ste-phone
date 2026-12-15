import { formatStoryContext } from "../data-source/public.ts";
import type { DataAppPublic, DataScope, CharacterProfile } from "../data-source/public.ts";
import { buildWechatPrompt } from "./wechat-prompt.ts";
import type { WechatConversation } from "./wechat.ts";
import type { wechatStickerCatalog } from "./wechat-stickers.ts";

/** 当前范围的帐号候选全部来自 Memory。 */
export async function readWechatRoster(data: DataAppPublic) {
  const scope = data.getSnapshot().context;
  if (!scope.available) {
    throw new Error(scope.message ?? "当前人物资料不可用");
  }
  const version = data.captureVersion(scope);
  const [people, identity] = await Promise.all([data.readCharacters(scope), data.identity(scope)]);
  data.assertVersion(scope, version);
  return { people, scopeId: identity.stableScopeId };
}

/** 单聊和群聊按参与人物取材，避免混用两次发布的资料。 */
export async function readWechatParticipants(
  data: DataAppPublic,
  scope: DataScope,
  participantIds: readonly string[],
) {
  const version = data.captureVersion(scope);
  const [people, related, story, gaps, recent, world] = await Promise.all([
    data.readCharacters(scope, participantIds),
    data.readRelatedBackground({ ...scope, participantIds }),
    data.readStoryContext(scope),
    data.readActiveInformationGaps(scope),
    data.readRecentChat({ ...scope, count: 10 }),
    data.readWorldState(scope),
  ]);
  data.assertVersion(scope, version);
  return { people, related, summary: formatStoryContext(story), gaps, recent, world };
}

/** 每轮只取一次材料；微信历史已包含刚保存的用户消息。 */
export async function readWechatPrompt(
  data: DataAppPublic,
  scope: DataScope,
  sender: CharacterProfile,
  recipient: CharacterProfile,
  conversation: WechatConversation,
  historyMessageLimit: number,
  stickers: ReturnType<typeof wechatStickerCatalog> = [],
): Promise<string> {
  const { people, related, summary, gaps, recent, world } = await readWechatParticipants(
    data,
    scope,
    [sender.id, recipient.id],
  );
  const freshSender = people.find((person) => person.id === sender.id);
  const freshRecipient = people.find((person) => person.id === recipient.id);
  if (!freshSender || !freshRecipient) {
    throw new Error("微信对话人物已不在当前资料中");
  }
  return buildWechatPrompt({
    sender: freshSender,
    recipient: freshRecipient,
    summary,
    gaps,
    related,
    recent,
    world,
    conversation,
    historyMessageLimit,
    stickers,
  });
}

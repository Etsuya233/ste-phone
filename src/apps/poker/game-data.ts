import type { AiTransport } from "../../core/ai/public.ts";
import type { ChatContext } from "../../core/chat/public.ts";
import type { CharacterProfile, DataAppPublic } from "../data-source/public.ts";
import { gameModels, type ModelSource } from "../game-center/public.ts";
import type { Person, PokerSnapshot, Setup } from "./domain.ts";

export interface PokerDependencies extends ModelSource {
  transport: AiTransport;
  chat: ChatContext;
  data: DataAppPublic;
}

export function tableSource({ chat, data }: PokerDependencies) {
  const current = chat.getSnapshot();
  const { sourceId, context, revision, characterRevision } = data.getSnapshot();
  const { chatIdentity, scopeId, available } = context;
  return {
    chat: current,
    binding: JSON.stringify([sourceId, chatIdentity, scopeId, available]),
    version: JSON.stringify([revision, characterRevision]),
    scope: current && chatIdentity && scopeId && available ? { chatIdentity, scopeId } : undefined,
    error: context.message || "请打开有 Memory 人物资料的聊天",
  };
}

export function watchModels(
  deps: ModelSource,
  update: (models: PokerSnapshot["models"], changed: boolean) => void,
) {
  function binding({ selected }: PokerSnapshot["models"]) {
    if (selected) {
      const { baseUrl } = deps.connections.getConnection(selected.id);
      return JSON.stringify([selected.id, selected.model, baseUrl]);
    }
  }
  let prior = binding(gameModels(deps));
  function refresh() {
    const models = gameModels(deps);
    const next = binding(models);
    const changed = prior !== next;
    prior = next;
    update(models, changed);
  }
  deps.connections.subscribe(refresh);
  deps.modelPreference.subscribe(refresh);
}

export function publicPerson({ id, name, avatar }: CharacterProfile): Person {
  return { id, name, avatar };
}

export function participants({ ids, human }: Setup, profiles: readonly CharacterProfile[]) {
  if (new Set(ids).size !== ids.length) {
    throw new Error("请为每个座位选择不同人物");
  }
  if (human !== null && (!Number.isInteger(human) || human < 0 || human >= ids.length)) {
    throw new Error("请选择自己的座位或旁观");
  }
  return ids.map((id) => {
    const person = profiles.find((profile) => profile.id === id);
    if (!person) {
      throw new Error("请为每个座位选择当前资料中的人物");
    }
    return person;
  });
}

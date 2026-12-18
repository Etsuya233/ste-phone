import { Type } from "typebox";

const id = Type.String({ minLength: 1 });
const ids = Type.Array(id, { minItems: 1, uniqueItems: true });
const table = Type.String({ minLength: 1 });
const paging = {
  offset: Type.Optional(Type.Integer({ minimum: 0 })),
  limit: Type.Optional(Type.Integer({ minimum: 1 })),
};
const strict = { additionalProperties: false };
export const schemas = {
  participants: Type.Object(
    {
      characterIds: Type.Optional(ids),
      include: Type.Optional(
        Type.Array(Type.Enum(["profiles", "relationships", "information_gaps"]), {
          minItems: 1,
          uniqueItems: true,
        }),
      ),
    },
    strict,
  ),
  story: Type.Object(
    {
      include: Type.Optional(
        Type.Array(Type.Enum(["world_state", "plot_recap", "story_context", "recent_chat"]), {
          minItems: 1,
          uniqueItems: true,
        }),
      ),
      recentChatCount: Type.Optional(Type.Integer({ minimum: 1 })),
      ...paging,
    },
    strict,
  ),
  tables: Type.Object({}, strict),
  browse: Type.Object(
    {
      table,
      query: Type.Optional(Type.String({ minLength: 1 })),
      characterIds: Type.Optional(ids),
      ...paging,
    },
    strict,
  ),
  records: Type.Object({ table, ids }, strict),
  related: Type.Object({ characterIds: Type.Optional(ids), ...paging }, strict),
};

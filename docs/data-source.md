# 手机公共资料与数据库

资料 App 提供剧情查询、资料浏览和聊天内人物覆写。来源为当前聊天绑定的 STE Memory 已提交数据。业务 API 见 [public.ts](../src/apps/data-source/public.ts)，设计取舍见 [ADR 0018](adr/0018-typed-story-data.md)。

## 阅读资料

首页按需显示世界状态、分类计数、剧情前情和自定义表。进入分类后按页读取，非空搜索会继续检查尚未加载的记录，也匹配字段名、人物覆写和引用显示值。搜索按页处理，替换关键词或离开页面时取消上一轮读取。人物详情可以跳转到直接关联的关系、物品、纪要、事件和信息差。点击已解析的引用可以继续查看对应记录。

[story-schema.ts](../src/apps/data-source/story-schema.ts) 定义预设字段和引用目标，每项能力单独检查。缺失的表显示不可用，类型不兼容时可以继续检查公开原文。可选扩展列允许缺失，存在时仍校验类型。用户自定义字段沿用来源顺序和显示标签。布尔值、多值和引用由 [display-source.ts](../src/apps/data-source/display-source.ts) 处理，按当前页需要批量查目标表，不把字段正文拆回结构化数据。

## 业务资料

| 查询                                                                     | 选取规则                                                                                                                                  |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `readCharacters`                                                         | 返回有效人物资料。传入稳定人物 ID 列表只读指定人物，同名人物不合并。                                                                      |
| `readRelationships`、`readItems`、`readImportantEvents`、`readLocations` | 按稳定身份查询。关系任一端、物品持有者、事件参与人物可用作筛选条件。物品位置、事件地点保留引用，持有不推断所有权。                        |
| `readChronicles`                                                         | 可按人物、记录、剧情起止时间、排序和数量筛选。`endedBy` 只选起止有效且已经结束的纪要。`readChronicleIndex` 供自动写作监听变更，不取正文。 |
| `readWorldState`                                                         | 返回名称、世界时间、地点文本、天气、当日着装、其他场景。保留空值，日记另行要求唯一且时间有效的世界状态。                                  |
| `readPlotSummaries`、`readPlotRecap`                                     | 可以分别取得原始总结和前情提要。覆盖旧总结不删除其记录。                                                                                  |
| `readInformationGaps`                                                    | 可按状态、人物或记录筛选，包括已消除和已失效的信息差。                                                                                    |

`readStoryContext` 返回提要、未覆盖的总结和未总结的纪要三组数据。总结边界由 `covered_summary` 显式引用确定，按创建时间与稳定身份的二进制升序比较。旧空间缺少提要表时标明 `recapAvailable: false`，读取全部总结。已有表但无提要时也读全部总结。纪要按 `plot_summary IS NULL` 选取。多条非空提要、失效边界和悬空的总结归属明确报错。`formatStoryContext` 仅负责文本排版，不调用模型或宏。

`readActiveInformationGaps` 取全部状态为「有效」的记录，不局限于当前对话参与者。表不存在时返回不可用原因，与已查询且结果为空区分。发言人物需要遵守认知现状，关联和旁白不能证明该人物知情。信息差是模型输入约束，无法保证模型绝不泄露秘密。

`readRelatedBackground` 从参与者沿显式引用扩展一层，保留关系方向、物品持有者、事件时间与进展、第三人简介和相关地点。第三人不再扩展。同一角色的姓名、性格、背景、近况和头像覆写保存在 `chatMetadata.ste_phone.characterOverrides`，归属当前 ST 聊天、稳定空间和人物。引用显示与业务取材使用有效姓名，不改写原始记录和历史署名。

`readRecentChat` 使用 Memory 的 `chat v1` 能力按请求条数返回楼层、角色、发送者、清洗后正文和清洗规则摘要。不直接访问 ST 消息原文。跨天补写日记排除当前近况、世界场景、聊天和当前认知。

## 一致性和查询边界

[PhoneDataService](../src/apps/data-source/data-service.ts) 维护来源、宿主聊天与人物覆写版本。一次组合取材前 `captureVersion`，读取结束后 `assertVersion`。聊天切换、人物编辑或来源更新会拒绝迟到结果。各 SQL 请求读取执行时的已提交数据，多次读取没有历史快照事务。查询失败和异常截断不会变成空结果。

[DatabaseSession](../src/apps/data-source/database-session.ts) 复用结构并合并同一代的描述请求。适配器以 `databaseKey` 和 `schemaKey` 区分加载与结构变更，在 `ste_phone` 下注册空视图数组。普通更新使结构缓存和已有结果过期，重新描述后可复用同一注册。SQL 仅访问当前范围公开表及列，每次最多 200 行、750 ms。完整业务查询按页读取。生产不携带第二份 SQLite，也不调用全量 `read()`。

业务应用使用 `DataAppPublic`。地图工具通过 `directory` 和 `records` 查询公开表和原始记录，按 `"$stable_id"` 分页。地图仅允许关联本轮实际返回的记录。Fake DBeaver 通过 `DatabaseAccess` 获得结构和只读 SQL，草稿、搜索及滚动按聊天与资料范围保存在内存。切换范围释放结果，刷新 ST 清空工作区。原始 SQL 结果不包含手机人物覆写。

## 旧 SQL 迁移

`src_*`、`phone_*` 视图和 `_phone_*` 别名列已移除。使用公开表键及 `"$record_id"`、`"$stable_id"`、`"$created_at"`、`"$updated_at"`、`"$display_text"`。表内引用保存实例 ID，持久关联使用稳定 ID。SQL 中的显示文本可能是上次保存的值。旧草稿不会自动改写。

```sql
SELECT "$stable_id", name FROM characters;
SELECT date("current_time"), current_location FROM story_state;
SELECT c.summary, p.name FROM chronicle c
JOIN json_each(c.related_characters) j
JOIN characters p ON p."$record_id" = j.value;
```

旧 `phone_characters.profile_text` 等拼接字段由资料模块格式化。完整迁移示例和验收清单见[改造方案](data-source-refactor.md)。

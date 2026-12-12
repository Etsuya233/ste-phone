# STE Phone — SillyTavern 插件发布分支

此分支由源码构建生成，源码与问题反馈：https://github.com/Etsuya233/ste-phone

## 安装与运行要求

当前版本：0.0.20。资料与数据库功能需要 **STE Memory >= 0.2.6**（提供 STE_MEMORY_API.database v1）。保存聊天数据还需启用 **STE Storage**（提供 STE_STORAGE_API v1），缺失时可读取和导出。请先安装依赖，再刷新 ST。

在 ST「扩展 → 安装扩展」中填写：

| 插件 | 仓库 URL | Branch or tag name |
| --- | --- | --- |
| STE Storage | https://github.com/Etsuya233/ste-storage.git | 留空 |
| STE Memory >= 0.2.6 | https://github.com/Etsuya233/ste-memory | release/sillytavern-plugin |
| STE Phone | https://github.com/Etsuya233/ste-phone | release/sillytavern-plugin |

安装后刷新页面，从聊天输入区的**魔法棒菜单 → 小手机**打开。更新时使用扩展面板的 Update。未连接 Memory 时手机外壳、秒表与组件应用仍可使用。

源提交：d916ad67c4fa60ae91c28267647450e3ec40936e（detached HEAD）

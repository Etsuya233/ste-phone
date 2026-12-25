# 前端开发规范

使用 React、TypeScript、普通 CSS 和 esbuild。生产入口为 `src/frontend/index.ts`，生产和预览共用 `src/bootstrap/create-phone.tsx` 组装模块与应用页面，入口分别注入宿主或模拟适配器。应用业务与页面集中在 `src/apps/<应用>/`，挂载位于 `src/frontend/host/mount-phone.tsx`，当前窗口在 `src/frontend/phone-app.tsx`，样式在 `src/frontend/theme.css`。不引入 Tailwind 与组件库。

插件在独立 Shadow DOM 内挂载，样式通过 bundle 同目录的 `style.css` 加载。manifest 也声明该样式，所有选择器必须以 `:host` 限定，确保 ST 在全局加载同一文件时不会影响宿主。手机弹层使用原生 dialog，内部内容位于同一 Shadow DOM。新增浮层也保持这条边界。

Shadow DOM 内部仍会继承宿主节点的可继承属性。ST 的全局文字阴影规则可覆盖 `:host` 上的重置，因此 `tokens.css` 在内部 React 根容器 `.phone-root` 清除 `text-shadow`，主屏名称等局部阴影由各自样式显式声明。新增页面沿用该根容器，无需逐页清除宿主阴影。

生产入口位于 ST 魔法棒菜单 `#extensionsMenu`，通过 `host/st-entry.tsx` 的 React portal 挂载到宿主文档，使用 ST 原生 `list-group-item`、图标和文字样式，不应用 Phone 的 CSS。`index.ts` 在加载时校验宿主菜单及按钮，将节点经 `mountPhone` 的 `menuEntry` 传给 `PhoneApp`。打开前通过魔法棒按钮关闭宿主菜单，关闭手机后焦点回到该按钮。独立预览省略 `menuEntry`，保留右下角入口与原来的焦点恢复行为。

独立预览入口为 `docs/ui/frontend-preview.tsx`，与生产共用挂载、React 组件和样式，禁止在生产中引用预览或 tmp 资源。

## Foundation

顶栏相关操作通过 `NavBarActionGroup` 显式分组，提供可访问名称，内部使用独立的 `Button`。经典风格保持横排，iOS 26 由组容器统一绘制玻璃背景、模糊和边缘，内部按钮只呈现各自的按压、焦点和禁用状态。双操作分组的导航栏使用等宽侧栏预留空间，保持标题居中；页面不要使用允许换行的正文操作容器承载顶栏按钮。

基础组件位于 `src/frontend/foundation/`，每个组件的 TSX 与 CSS 分文件存放，`foundation.tsx` 仅显式导出，`foundation.css` 汇总样式。页面使用组件提供的视觉，自己的 CSS 只调整布局。颜色、字体、间距、控件尺寸统一读取 `tokens.css`。

经典 iOS、iOS 26、Metro 和 Material 3 的分组行由 `foundation/grouped-list.css` 统一管理。列表项、独立开关、复选框、表单字段和滑块作为分组的直接子节点时共用行边距。内嵌开关不重复增加边距。主题用 `--list-row-inset`、`--list-row-height`、`--list-row-font` 控制布局和字号。经典 iOS 和 iOS 26 通过 `--list-divider-content` 启用相邻行分隔线，带图标的行可用 `--separator-start` 对齐文字。Metro 用留白区分行，Material 3 用分块间距。业务页面不需要为这些行另加分隔线。

悬浮输入栏将 `Toolbar variant="composer"` 放在 `Page` 的浮动底栏，直接包含 `ComposerInput` 和发送按钮。外层负责背景、轮廓和键盘焦点，文本区透明且不重复描边。独立输入框仍有自己的边框。

Agent 对话组件位于 `src/frontend/agent/`。`AgentRun` 收起连续的思考、工具调用和旁白，内层用 `AgentThinking` 和 `AgentToolCall` 展开单步详情。`AgentPayload` 负责参数和结果的排版与复制。当前对话页用 `agentTranscript` 从 Pi 消息生成展示内容，按调用 ID 配对工具和结果，不单独存储步骤。

字体按界面分工：手机外壳使用 Inter 并优先使用 Apple 平台字体；日记界面使用 Noto Serif SC 衬线体，正文与署名使用 LXGW WenKai 手写体。首次打开手机时加载 Inter，首次使用日记或图乐园时加载衬线体和手写体。字体由 `use-phone-fonts.ts` 通过 Google Fonts 与 jsDelivr 声明，不打包字体文件；字体网络请求不阻塞手机使用，加载失败时回退到 Georgia、楷体或本机衬线字体。资料搜索只展示 Placeholder，并保留 `aria-label`，聚焦时不显示 outline。资料首页的来源信息在连接正常时收起，异常时展开。展开后用静态 `ListCell` 显示来源字段。

`Page` 的 `navBar` 插槽使用 `NavBar`，返回文案、行为及 `right` 操作由调用方传入。`footer` 插槽直接放底栏组件。`Page` 用 `ResizeObserver` 跟踪底栏实际高度，同步更新内容的 `padding-bottom` 和 `scroll-padding-bottom`。输入框换行、附件展开或播放器出现时，业务页面无需上报高度或额外预留安全区。

默认 `footerLayout="attached"` 把 Home 条的安全区放在底栏内部，测量结果已包含这段留白。悬浮 Dock 使用 `footerLayout="floating"`，`Page` 将底栏下方的间距和安全区一并计入避让。没有底栏时只保留系统安全区。

桌面滚动条由 `foundation/scrollbar.css` 统一绘制。主题可覆盖 `--scrollbar-ink`、`--scrollbar-active`、`--scrollbar-radius` 和 `--scrollbar-sheen`，分别控制滑块颜色、交互色、圆角和高光。Chromium 下 Page 的纵向轨道复用 `--page-top` 与 `--page-bottom`，保留完整的滚动视口供玻璃栏和虚拟列表使用。嵌套列表按自己的边界滚动，只有延伸至系统栏下方时才单独给轨道留出间距。触屏和强制颜色模式沿用系统滚动条。

默认 `layout="scroll"` 让内容层铺满屏幕。文字、图片可以滚到栏后，首尾内容和聚焦目标停在可操作范围内。搜索框放进 `NavBar` 的 `center` 插槽替代标题。固定在列表上方的筛选器需计入滚动定位的顶部避让高度。内部自行滚动的浏览器、日记书架使用 `layout="viewport"`。照片和地图使用 `layout="immersive"`，在 iOS 26 下画面延伸至栏后，浮动控件仍按 `--page-top` 和 `--page-bottom` 避让。

工具栏使用 `footer={<Toolbar>…</Toolbar>}`。专用页面需要随主题切换为 Metro 操作栏时，使用 `ActionToolbar` 声明按钮，其他主题通过子函数把按钮放入 `Toolbar`。多栏目页可设置 `tabs.actionsInTabBar`，将操作与底部栏目排在同一行，Metro 仍使用独立操作栏。iOS 26 下，直接放入的按钮和非空 `output` 计数各自悬浮。相关按钮放入带有 `role="group"` 和 `aria-label` 的容器，共用一块玻璃，组间空白可滚动。播放器等连续控件使用 `variant="panel"`。日记书架的分页直接放入 `footer`，保留原有页点和页码。

整行主操作使用 `variant="action"`，输入表单使用 `variant="composer"`。有多组独立控件时使用 `variant="grouped"`，在各组容器上加 `data-toolbar-group`。iOS 26 由 `ios26-footer.css` 统一绘制玻璃背景和底部渐隐，渐隐区域允许触摸滚动。

标准列表和多栏目首页使用 `AppPage`，传入 `title`、`back`、`actions`、`tabs`。栏目选择仍归业务页面，`appName` 用作 Pivot 上方的应用名，`pivotLabel` 可提供横向标题。每个操作只声明一次回调、禁用状态、名称与图标。普通顶栏默认显示名称，也可用 `navContent` 指定短文案或 `navIcon` 显示图标。Metro 把操作放入底部 `ApplicationBar`，`more` 仅提供已有功能的额外快捷入口。日记分页等专用底栏可与操作栏共存。聊天、编辑器、地图等继续用 `Page` 组合专用导航与底栏。

页面声明操作时，普通按钮传 `onClick`，跨栏提交表单传 `form` 对应表单 id，校验和保存由表单的 `onSubmit` 统一处理。常规主题用 `actions.items` 放顶栏按钮，`actions.toolbar.items` 放底栏按钮，`render` 将底栏按钮与计数等内容组合。Metro 把两组操作合并到同一条操作栏。标题旁的角色切换等内容放在 `titleAccessory`。受控搜索用 `SearchField`，清空后焦点回到输入框。空列表、无搜索结果和可重试错误用 `EmptyState`。列表行的头像放在 `ListCell.leading`，单选行用 `RadioCell`，编辑等独立操作放在 `accessory`。

横向栏目需要跟手预览时，给 `AppPage` 传入按栏目名渲染内容的子函数。公共层按栏目记住滚动位置，Pivot 仅在拖动期间额外挂载一个不可交互的相邻页。页面将搜索、草稿等状态放在栏目外，避免切换时丢失。预览中不应触发写入、抢焦点或标记已读。

表单单行输入使用 `TextField`，金额等前缀放在 `leading`。多行输入使用 `TextAreaField`，提供可见标签或 `aria-label`。随内容增高的聊天和评论输入使用 `ComposerInput`，通过 CSS 限制最大高度。表单内有一个发送按钮时可开启 `submitOnEnter`，回车触发 `type="submit"` 按钮，保留输入法选词与 Shift+Enter 换行。多选使用受控的 `Checkbox`，标签包含可点击内容，避免再嵌套按钮。

多行文本需要字数提示时，给 `TextAreaField` 传受控字符串、`showCount` 和实际的 `maxLength`。计数与原生输入限制一致，字段的 `error` 与已有说明共同关联到输入。有限选项用 `SelectField`，连续数值用 `RangeField`，带单位的读数传 `valueText`。分段控件的标题已由页面表达时，用 `hideLabel` 保留辅助名称。`SearchField` 的 ref、焦点和键盘事件指向实际输入框。

页面内联反馈使用 `Notice`，支持 info、success、warning 和 error。错误会立即播报，其他状态使用礼貌播报。可操作的确认框仍由 `Alert` 承担。

系统主题样式只处理公共组件、系统外壳和通用标记。应用专属的主题样式留在 `src/apps/<应用>/ui`，通过 `:host [data-system-style="metro"]` 等选择器限定到应用自己的类名。例如备忘录维护纸张、卡片和角色入口的外观，公共层负责标题排版和操作位置。自绘列表项用 `data-list-item` 参与进场动画，按压目标用 `data-pressable`，组合搜索控件可用 `data-search-field` 让主题绘制外框。

`frontend/system/presentation.ts` 按系统风格选择标题、栏目、操作位置、按压反馈和栈转场。新增布局时在 Foundation 组合组件，保留同一个 Page、滚动容器和业务子树。不要在业务应用判断主题或用主题重建页面。新增转场在 CSS 中通过 `data-transition` 定义 push、pop、drag、reset，同时提供回弹中再次拖动时从变换矩阵读取进度的方法。当前层动画结束驱动导航收尾，子元素动画不得替代它。按压和转场统一遵循系统动画开关及减少动态效果偏好。

底部导航使用 `TabBar`，传入 `label`、`items`、`value` 和 `onSelect`。每项提供 `name` 和 `icon`，组件自动为当前项设置 `aria-current="page"`。实心图标内部需反白的细节标为 `ios-tab-icon-detail`。iOS 26 的悬浮样式由 `ios26-tab-bar.css` 统一提供。

分组菜单共用 `GroupedList` 和 `ListCell`，有图标时可在 `leading` 传入 `ListIcon`。应用提供图形和色彩，主题控制外形和间距。带动态副标题的操作行可传入稳定的 `label`，读屏器会把副标题作为描述。Metro 的菜单在普通页、大标题页和 Pivot 页都使用无框大字，次要说明放在下方。iOS 26 的分隔线从正文起点向右延伸，头像等自绘前缀可在行上设置 `--separator-start`。

`Switch` 使用受控 `checked` / `onCheckedChange`，`SegmentedControl` 使用受控 `value` / `onValueChange`；状态属于调用页面，不在组件内部复制或持久化。分段控件使用同组原生 radio 的键盘行为。`ListCell` 的点击行与带尾部交互控件的静态行分开使用，避免嵌套按钮。按钮默认 `type="button"`，用于表单提交时显式指定 `type="submit"`。

Foundation 组件应用位于 `src/apps/foundation/ui/`，可从主屏打开，也可通过独立预览的 `?foundation=1` 快捷进入。应用共用生产组件和 CSS，自有样式只调整布局；开发预览入口仍位于 `docs/ui/`，生产代码不引用该入口。新增组件需有实际页面或明确的组件应用验收场景。

`ActionSheet` 提供 iOS 7 风格底部操作菜单，在当前 App 的页面坐标内绘制遮罩和分组按钮。菜单打开时底层页面设为 inert，支持点击遮罩或 Escape 关闭、Tab 焦点循环，关闭后焦点回到触发按钮；`control` 插槽可在说明与操作之间放置开关等控件，初始焦点和 Tab 顺序包含该控件。日记详情页通过导航栏右侧菜单使用该组件。

`NavigationStack` 接收初始路由和路由渲染函数，入栈后保留之前页面的 DOM、控件状态与滚动容器；仅在出栈动画完成后移除顶页。隐藏页使用 `hidden` 和 `inert`，默认平移入栈 200ms，Metro 翻转入栈 320ms，新页挂载后即可接收下一次操作，立即返回会中断入栈动画，正常出栈期间阻止重复导航，支持减少动态效果，返回恢复触发入口的焦点。路由页需各自拥有页面状态，异步数据由共享服务更新。外层 `active` 控制前台焦点与副作用，后台页不得抢焦点；聊天归属变化通过栈的 key 重建资料栈，数据库工作区仍由原服务按聊天拥有。

页面在 NavBar 的 back 中声明返回动作和禁用状态。使用自绘界面或临时面板时，可在对应元素上用 Foundation 的 `ref={backAction({ onClick }, "menu")}` 注册返回动作，弹窗用 `dialog`，普通页面用 `page`。系统键和未被控件消费的 Escape 依次交给弹窗、菜单、页面处理。隐藏、预览和非前台页面不参与，禁用的动作会阻止继续返回。Metro 省略顶栏返回键，原有的取消、完成和保存操作仍由应用声明。

标准 NavigationStack 在有上一页且返回动作可用时支持全屏右滑。左侧 10% 区域更宽容，输入、选区、弹层、地图和横向滚动容器保留自己的交互。松手时直接调用页面的返回动作，保留应用自己的草稿确认逻辑。Metro 的 Pivot 页面优先横滑切换栏目，详情页右滑返回。翻转时导航栈提供实色底板。默认平移保持两层页面不透明，上一页只位移，当前页用边缘投影表达层次，避免整页透明度变化透出壁纸。图标桌面名称使用独立阴影 token，Dock 只显示图标并保留按钮的无障碍名称。

桌面布局由 `presentationFor(style).desktop` 选择，组件在 `frontend/apps/home/desktop.ts` 中登记。应用商店、应用启动和自动化统一读取 `homeScreen.getInstalled()`。图标桌面的 grid 与 Dock 仍保存完整的安装顺序，Metro 另存 `metroHome`，取消固定只改磁贴，卸载同步移除两处入口。新安装的应用可从「所有应用」固定到开始屏幕。

Metro 的列表和磁贴只通过 Tilt 反馈按压，主题色保留给选中状态和磁贴本身。自绘列表按钮使用 `data-pressable`，按下时保持原有底色、文字颜色和透明度。Tilt 只跟踪当前指针，移动达到 7 个逻辑像素或取消触摸即解除，不抢占横滑、列表滚动或磁贴编辑。系统按键和状态栏禁止长按选字，应用正文和输入框仍允许选择。长按键只拦截原生菜单，WebKit 需要保留 `pointerdown` 默认行为以生成短按点击。

透视壁纸按开始屏幕可视区域等比裁剪，各磁贴显示同一画面的对应部分。`metro-home.tsx` 同步滚动位置与视差进度，`metro-start.css` 定义裁剪位置与视差幅度。关闭动画时仍补偿滚动位移，使壁纸固定在屏幕上。

应用可通过 `AppDefinition.homeContent` 发布只读预览，接线位于 `bootstrap/home-content.ts`。桌面决定预览的尺寸、排版、动画和订阅时机。切换聊天时先清空预览，核对宿主聊天与稳定空间身份后再显示内容。预览不能启动应用、触发模型或扫描图库。Metro 小磁贴只显示图标，锁屏、后台和应用列表暂停内容订阅，关闭系统动画或开启减少动态效果时保留实时更新并停止轮播。

## 手机会话与设置

外观设置中的 `deviceModel` 可以是具体机型或 `auto`。新设置默认跟随主题，旧设置保留已存的具体机型。设置模块在 `public.ts` 的 `deviceOptions` 声明机型选项，主题目录的 `defaultDevice` 指定推荐机型。机身几何与下边框能力由 `device/device-models.ts` 定义，机身样式按 data-device 选择。PhoneApp 解析机型并计算显示位置，切换风格、机型或全屏不改变 App key 或导航栈。

在 `system/presentation.ts` 通过 `switcher`、`lockClock` 和 `indicators` 分别选择后台布局、锁屏时钟和状态栏图标。机型负责屏幕尺寸与灵动岛避让。应用自绘深色背景时，在 `Page` 或 `AppPage` 声明 `lightStatusBar`。只有前台栈顶页面能改变外层状态栏和同排按键，卡片内状态栏按各自的页面独立取色。应用内的导航按钮配色仍由应用维护。

在 `system/presentation.ts` 为主题选用导航方式，声明按键位置、是否提供系统返回和解锁方式。新导航在 `device/system-controls.tsx` 登记组件。仅在完整机身支持下边框按键时使用机身按键，手势条始终位于屏内。屏内控件在 `device/system-controls.css` 声明底部安全区，应用底栏和后台预览统一避让。Metro 系统三键与应用操作栏独立，开始键从应用回到上次的桌面页，在桌面再按一次回到磁贴。两侧滚动容器保持挂载，磁贴编辑状态独立于当前页。搜索键调用桌面提供的应用搜索入口。

Material 3 的颜色和形状角色集中于 `src/frontend/material3.css`，通过 Foundation token 映射给现有页面；共享控件的形状、布局和交互状态由 `src/frontend/material3-components.css` 定义。分组的直接子项各自绘制填充表面，内侧小圆角、外侧大圆角，避免把一项中的输入和操作按钮拆成多个卡片。普通模式以填充色和文字强调标记键盘焦点，系统强制配色模式使用系统焦点轮廓。Material 3 后台沿用横向卡片布局，卡片尺寸、拖动、点击区域共用 `ExposeLayout.arrangement`。所有风格沿用同一套控件语义与事件处理，外观设置数据继续使用现有版本。

锁屏属于设备内存会话，生命周期由 device/use-screen-lock.ts 管理。电源键先熄屏，点击黑屏、电源键或短按 Home 唤醒到锁屏。亮屏时经典 Home 按住 600ms 解锁，手势条和 Metro 上滑解锁。锁屏与解锁中工作区保持 inert，保留应用和后台任务。关闭重开保留锁屏状态，解锁后恢复原页面与输入焦点。

device/lock-screen.tsx 和状态栏共用分钟校时。useUnlockSwipe 按逻辑像素处理指针捕获和取消。手势条风格只平移时钟与提示层，Metro 将壁纸和状态栏一起上移。滑动不足时回弹。按 Enter 或空格遵循相同的上滑或长按规则。动画结束后恢复交互，减少动态效果时直接完成。

设置 v9 的可选字段 `appearance.displayMode` 缺省时，外观快照按 `auto` 读取，不触发保存。`PhoneApp` 仅在自动模式按宽度判断，酒馆入口在布局宽度不超过 480px 时全屏，独立预览用 `responsive=1` 对照。`fullscreen` 始终铺满可见视口，`device` 始终显示完整机身并开启顶部和灵动岛拖动。切换模式沿用原来的 dialog 和应用实例。

完整机身缩放使用布局视口尺寸，键盘后的可见视口只参与窗口位置和输入避让；触控主输入设备中，输入引发的同宽布局高度收缩保留输入前高度，直到键盘收起。宽度变化后重算比例，桌面真实窗口调整仍生效。视口订阅、帧调度和键盘阶段归 `device/use-phone-viewport.ts`；输入避让先按 Page 的 scroll-padding 滚动手机内部内容，再移动机身让焦点输入框位于可见视口内。可见区域必须先由 fixed dialog 的 client rect 与 CSS top 校准到输入框所在坐标系，避免 Safari 在键盘平移后重复计算 offsetTop。切换输入框、textarea 增高、键盘收起及窗口关闭均重新测量或清除偏移，不滚动 ST 文档。

`src/bootstrap/create-phone.tsx` 向外壳提供各 App 的渲染定义，外壳只管理挂载与界面生命周期，不导入各 App 内部实现。各 App 首次打开时挂载，Home 退到后台；Expose 随系统风格展示真实页面预览：经典横向卡片、iOS 26 大圆角叠放卡片或 Metro 直角大卡片，只有明确退出动画完成才卸载 App 页面。手动调低应用数量上限时，设置页和设备共用 `appsBeyondLimit` 算出最久未使用的页面，先确认退出名单再保存。dialog 关闭保留 `PhoneDevice` 和各 App 的内存会话，重开恢复原前台页，刷新 ST 结束会话。后台 App 保持 DOM，平时使用 `hidden`；Expose 只在原父节点上缩放、位移这些页面，内容 wrapper 始终按 `active` 使用 `inert` 与 `aria-hidden`。预览点击和手势由独立透明层处理，不复制 App、截取页面或改变组件 key。默认启动和后台选卡为 240ms，从前台上滑松手进入后台时保留最后一帧的位置、缩放和圆角，过渡 360ms 到选中卡片，默认恢复为 320ms，退出单卡为 230ms。iOS 26 从图标展开，启动和恢复均为 340ms。Metro 启动翻转 340ms，退出翻转 300ms，恢复时用 245ms 放大当前卡片。后台应用的导航回调引用稳定，拖动按动画帧更新卡片和点击区域，屏外卡片用 content-visibility 暂停绘制。秒表使用 `performance.now()` 累计后台时间，`active` 只允许前台执行显示 RAF；状态栏关闭时停止时钟定时器。DB 滚动监听与恢复仅在前台页执行，避免隐藏容器的零尺寸污染按聊天的滚动缓存。

Metro 短按返回执行前台返回动作，按住 600ms 进入 Expose。经典风格的实体与软件 Home 单击立即返回主屏，280ms 内再次按下进入 Expose。首次返回导致的页面变化保留双击识别。手势导航使用底部 Home 条，快速上滑松手返回主屏，上滑按住时只让前台应用跟手缩放，其他应用保持隐藏，松手时才按速度和停留状态决定是否进入 Expose，下拉可撤销，12 个逻辑像素内的轻微抖动不重置停留起点，触摸区域覆盖整个底部安全区。Home 控制器集中持有长按、上滑停留、指针与键盘归属，关闭、页面变化、切机型、失焦、指针取消及卸载均取消未完成操作，进入锁屏时清除双击记录；经典 Home 从黑屏唤醒到锁屏可保留同一次 Home 长按计时。已触发长按或手势后抑制迟到 click，避免再次导航。

后台预览（Expose）按主题选择布局。iOS 26 使用模糊主屏和叠放卡片，标题位于卡片上方且仅当前卡展示名称，较早应用收叠在左侧。经典布局保持下方标题与等距轨道。Metro 保留一条系统状态栏，卡片与标题避让屏内按键，标题复用开始屏幕图标。只有当前卡片显示关闭按钮，点击和上滑都走相同的退出确认逻辑。卡片与手势层共用 `device/expose-layout.ts` 的几何计算，真实页面固定挂载于同一个 `app-deck`，内部层级不会遮住 Home 或锁屏。

指针捕获、拖动与取消由 `device/use-expose-gesture.ts` 管理。卡片在原生 click 触发时才恢复应用，避免触屏松手后点击落到下层控件。左右拖动或方向键选择，点按或 Enter 打开，上滑 90 个逻辑像素或 Delete 退出。只有当前卡参与 Tab，删除后聚焦邻卡，全部退出后自动返回主屏，空后台不进入 Expose。关闭发生于动画期间时收敛到动画目标，清除拖动，并完成正在退出的应用，避免重开卡在转场。减少动态效果关闭卡片与轨道的补间动画。

全局壁纸由 `src/apps/settings/settings-service.ts` 的 `PhoneSettingsService` 持有，设置页面只消费注入的服务。外壳通过 `src/apps/settings/public.ts` 的 `WallpaperReader` 订阅含图片 URL 的只读快照；模型消费者通过 `ModelConnectionsReader` 读取无凭据摘要，并显式取得独立连接配置副本。设置页面尚未打开或已退出时，这些读取仍然有效。图库只包含默认渐变和 Phone 上传的图片，三列 9:16 竖向缩略图，不显示文件名、说明或成功提示。「+」选择图片，实际解码通过后上传，成功进入独立全幅预览页；Blur 只修改预览，点「设定」保存并返回图库。导航栈保留图库滚动与页面状态，上传完成时页面退到后台则等待它回到前台再进入预览；离开已卸载的图库不发布迟到响应。

生产接线使用 ST 的公开 `getContext()`、`extensionSettings.ste_phone`、`saveSettingsDebounced()`，图片通过 `POST /api/images/upload` 和 `POST /api/images/list`。固定 `ch_name` / `folder` 为 `ste-phone-wallpapers`，文件名使用 `crypto.getRandomValues()` 生成 128 位唯一值，原文件名和用户路径不进入请求。浏览器实际解码图片，核心服务限定 PNG、JPEG、WebP 与 10 MB；读取/上传失败显示简短错误，读取可重试，默认渐变始终可选。v8 设置保存手机外形、系统风格、所选图片路径、Blur、模型连接、默认连接、地图专用连接 ID、微信发送模式、AI 历史消息条数和主屏/Dock 有序应用 ID；v5 及更早版本补默认 100 条 AI 历史窗口，当前非法条数明确报错；v4 升级添加默认的微信延迟发送；v3 升级添加默认布局与 App Store；v1 旧地址列表与背景选择显式迁移为默认渐变，Blur 保留；v2 保留已有壁纸并补空连接。壁纸和连接使用服务的语义方法更新当前设置，页面不提交全量设置快照。

模型连接列表与编辑页使用相同 NavigationStack，TextField 提供带标签的输入及尾部显隐操作。连接以稳定 ID 关联默认选择，支持无默认；整行用原生 radio 选择，左侧显示蓝色勾，右侧圆圈 i 按钮独立进入编辑，不嵌套交互控件。编辑页按草稿显式保存，未保存返回显示页内舍弃确认并滚入可见区域。

编辑页用 `SelectField` 选择会话标识传递方式，仅自定义模式展示请求头名称。修改模式或头名时沿用连接草稿的测试取消、错误清理和未保存确认流程。旧连接默认自动识别，设置只保留传递方式和自定义头名。每次点击测试都由设置模块生成独立 ID，通过 `generateText` 发送简短提示，保留原有输出限制和 60 秒超时。Home、Expose 预览及关闭手机保留运行。独立预览注入 `docs/ui/preview-ai-transport.ts`，不请求真实模型服务。

Core 在 `src/core/ai/public.ts` 声明绑定连接快照的 `createStream` 契约。生产传输在 `src/infrastructure/host/ai-transport.ts` 分开处理宿主 CSRF 头与上游参数。Pi 通过每次调用的 `options.sessionId` 传递会话归属。请求日志保留模型输入和错误原文，排查问题时注意上游可能回显凭据。

短暂成功反馈由 `Page` 或 `AppPage` 的 `toast` 属性接收。当有新事件时传入新的 `{ message }` 对象，提示显示在底栏上方，两秒后消失。错误使用 `Notice tone="error"` 留在页面内。复制场景用 `useCopyText(source)` 处理连续点击、来源变化和迟到结果，来源应使用稳定的记录或文本。

Foundation Alert 在当前 App 的页面坐标内绘制遮罩、面板与操作区，不使用跨出手机屏幕的顶层 dialog。连接测试用 Alert 展示流式进度、成功回复及失败重试，底层 Page 设为 inert；仅前台 Alert 获取焦点，Tab/Shift+Tab 留在操作区，Escape 关闭弹窗且不关闭外层手机。关闭后恢复测试按钮焦点；Home 与关闭手机保留弹窗和调用，回前台再聚焦。正文超长时面板内滚动，操作按钮始终可达，减少动态效果时停用加载动画。

独立预览在 `docs/ui/preview-wallpapers.ts` 使用 IndexedDB 的 Blob 存储和自增 ID，localStorage 只保存稳定 ID 与设置。启动时从 Blob 重建会话 object URL，图片 URL 不写入持久配置，不使用安全上下文限定的 randomUUID。对象 URL 生命周期覆盖 Home、Expose 和 dialog 关闭，页面真正卸载时统一回收；BFCache 暂存时保持可用。预览资源和生产接线互相隔离。壁纸位于独立背景层，Blur 只作用于该层。

资料业务和查询缓存由 `src/apps/data-source/data-service.ts` 持有，数据库通过资料的 `public.ts` 读取结构和执行查询，自有 `DatabaseWorkspace` 仅管理编辑工作区。Core `ChatContext` 由 ST 适配器独立发布当前聊天身份，无 Memory 时仍可读取；资料请求继续显式携带自己的聊天与范围归属。应用定义可接收前后台、窗口显隐及 Expose 退出通知，任务取消与保存策略由应用决定。

日记入口的书目由 `src/apps/diary/diary-books.ts` 从当前作者与已保存条目归组，第一项固定为「大家的日记」，其余按每本书最后一条日记的实际写入时间 `createdAt` 倒序；没写过的书按姓名与稳定 id 排在后面。人物离开资料后旧书仍可阅读并标记为不可写。首页用原生横向 `scroll-snap` 展示大封面，翻页按钮、圆点、方向键和点击共用同一份当前书状态。写作人由进入的书决定，只有点写作动作才调用 `selectAuthor`；「大家的日记」沿用上一次的执笔人。生成中、保存失败和不可写书目分别阻断其他书的写作入口。

日记回复使用 `{body,imagePrompt}` JSON，完整校验后展示正文，生成期间只显示写作状态，避免协议内容进入阅读页。`diary-images.ts` 负责旧文提炼、Hub 生图、图片关联与移除语义；`diary-service.ts` 保留聊天任务归属与写入互斥，正文保存成功才启动可选的自动配图。详情配图以相纸样式附在阅读页，点开进入大图，描述编辑、选图和大图各有明确页面。选图先在同一页内预览再确认，当前配图在共享网格中标记；移除只清除图片引用并保留描述。选图只在打开和刷新时读 Hub，图片存储归 Hub，日记只保存单张引用。Home 和关闭继续，聊天切换、资料实例变化或 Expose 退出停止本地关联，Hub 迟到结果留在图库。保存失败保留原数据与编辑草稿；宿主适配器在提交时同步发布到当前聊天元数据，后续备份完成时不再回写。

## 状态与验收

开发前明确状态属于全局设置、ST 当前对话或手机内部会话，以及读取、写入和离开页面的行为。已有公共组件与业务能力优先复用，ST 接线与页面展示保持清晰边界。

先完成窄屏的完整操作流程，再适配桌面。处理宿主全局样式对插件控件、浮层和文字的影响，插件样式也不得污染宿主。

异步操作应绑定发起时的对话和会话身份，验证切换后的响应归属。写入流程明确区分提交与持久化结果，错误应可见。

验收覆盖成功、空态、失败、切换上下文以及涉及编辑时的未保存离开。公共组件修改需要验证调用页面；ST 接入与持久化需要在真实宿主内验证。预览要求见 [前端开发与验收](frontend-preview.md)。

## 微信朋友圈

发现页、信息流、发布和详情分别拥有页面职责，路由由微信入口选择。发布页由作者行、正文和三列媒体网格组成，直接添加图片或视频，合计最多 9 个，可混排。点按媒体进入同一路由内的编辑页，图片编辑描述与 Prompt，视频编辑描述；各项均可排序和删除，修改实时写回草稿，返回不会丢失。发布与评论草稿留在页面生命周期中，NavigationStack 保留 Home、关闭与返回前的状态；未保存离开显式确认。发布按钮在正文与媒体均为空、媒体超过 9 个或任一描述为空时禁用，缺失描述同时在网格红点和字段提示中定位。历史阅读范围 `momentsScopeId` 与当前有效人物范围分别维护，资料断开仍可读历史，新增操作始终核对当前帐号与有效范围。

微信聊天与评论输入框共用分组式 `Toolbar`。朋友圈从导航栏「发布」选择自己写或 AI 起草。信息流只读缩略图，详情按需加载原图，点实图进入 `WechatMomentPhotos`，按媒体顺序在已有实图之间翻页。编辑配图单独进入编辑页。`useRevealComments` 只在从评论入口打开或新评论写入后定位，避免刷新时打断阅读。

朋友圈数据与纯规则集中于 `wechat-moments.ts`，按稳定空间分组，追加顺序决定显示顺序；媒体以数组顺序展示，每项自身区分图片或视频，动态不再保存整体媒体类型；图片项包含短描述、可选绘图 Prompt 和可选 Hub 图片引用，视频保留文本描述。图片任务按完整媒体列表的位置寻址。`wechat-moments-service.ts` 接收语义操作并复用 `WechatWrites`，不让页面提交微信整体快照。`wechat-moments-storage.ts` 在宿主与预览读写边界校验，微信当前数据版本为 v2，宿主与预览统一通过 `wechat-migrations.ts` 读取；v1 缺朋友圈字段表示空朋友圈，旧无媒体、图片描述数组、图片项数组和单视频结构仅在 v1→v2 中转换。已使用媒体数组的 v1 同样升级版本，v2 只校验当前结构。读取不写盘，下次正常保存时持久化，损坏或未来版本直接报错。

朋友圈 AI 独立组织取材和协议，不复用双人私聊的历史或屏障。发布一次一条、互动一次 0—5 条，已有评论引用和批内前序引用明确区分。任务固定发起输入，微信单聊与朋友圈生成互斥；AI 动态生成后校验并返回固定作者的草稿，由用户编辑并显式发布；互动生成后整批校验并保存，取消保存沿用已有适配器能力，不添加新的恢复或事务机制。

全局任务提示在微信 App 的 flex 布局内占据实际高度，导航容器提供定位上下文约束绝对定位的 NavigationStack。提示消费底部安全区，存在提示时页面不再重复预留，防止停止与确认按钮落在手机 Home/关闭控件下面。朋友圈任务期间单聊发送、队列、表情提交和重试均禁用，输入仍可编辑。

信息流按媒体数量选择单图、两列或三列，正文、媒体、时间和评论入口对齐作者名下，时间与评论数量共用一行；详情统一单列展示实图或描述占位，完整日期留在正文末尾。评论在信息流收进浅灰面板，详情按条分隔并保持平铺，评论输入固定在 Page 底栏，回复目标、错误和发送按钮都由该底栏承载。AI 互动入口位于评论标题行，删除动态收进导航栏 `···` 菜单；互动结束后由详情页消费发起页回调，定位到第一条新增评论并显示新增数量，避免用户返回顶部后看不到结果。

## 主屏与 App Store

应用静态目录位于 `src/core/launcher/catalog.ts`，统一 ID、名称、描述与卸载权限。设置模块通过 `HomeScreenSettings` 公开安装、卸载、移动及只读布局快照，生产与预览共用 v4 配置迁移；主屏和 App Store 不各自持有可修改的安装状态。应用图标由 `src/frontend/system/app-icon.tsx` 定义图形、`src/frontend/system/app-icon.css` 统一维护底色与细节，主屏、App Store 和 Expose 共用同一枚图标，业务应用不再各自覆盖图标样式。主屏拖动只更新手势内草稿，松手提交移动，取消手势恢复已保存布局。长按、右键或 F2 进入编辑，点击主屏空白处、Home 或 Escape 退出；关闭手机时结束编辑与未提交手势。资料、设置、App Store 可移动但不可卸载，Dock 容量四个。卸载保存成功后外壳通知运行中应用退出并移除会话，业务存储不清空；重新安装追加到主屏末尾。App Store 页面通过 bootstrap 注入系统打开应用的回调，不直接导入设备实现。

## Image Hub 应用

图库在 `src/apps/gallery/` 提供 `GalleryPublic`。消费方用 `browse()` 读取两种来源、分别展示错误，通过 `galleryImageKey()` 比较来源和 ID，保存时保留来源、ID 与路径；`imageUrl()` 用于渲染，其中独立预览会把稳定路径转换为会话 object URL。刷新失败保留对应来源上次成功的照片，切换来源后只展示对应图片；返回前台时重新读取。图库大图使用打开时的列表快照。

手机图库的上传任务归 `GalleryService` 持有，Home、关闭手机和 Expose 退出页面都不取消。单次上传逐张验证并提交文件、索引，只有两步均成功才计入进度。取消先中止当前文件请求，再停止后续照片；已有宿主成功响应则继续提交该照片索引。索引失败保留该次文件结果，重试只提交索引。生产索引与预览存储见 [图库来源与保存](../adr/0013-gallery-photo-sources.md)。

图乐园及各应用的生图仍使用 Core `ImageHub` 契约。宿主适配器在调用时检查 `ST_IMAGE_HUB_API v1`。Hub 负责参考图匹配、生成和保存；生成结果在图乐园内按 ID 合并，在业务应用中关联时标记来源为 Hub。日记 v1 → v2、微信 v3 → v4、Twitter 内层数据 v1 → v2、人物资料覆写 v1 → v2 保留已保存的 Hub 路径并补来源。旧 Twitter 头像只有 URL，读取时保留原地址；再次选图才保存来源和 ID。

朋友圈配图通过注入的 ImageHub 与图乐园共用生图能力。手动发布与 AI 动态共用草稿编辑页，正文、描述、Prompt 和图片引用作为同一草稿维护；图片以三列网格展示缩略图和缺描述标记，单图页负责描述、Prompt、AI 完善、生成、图库选图、调序与删除，显式发布后才写入朋友圈。详情页继续支持编辑 Prompt、AI 完善后手动生成或换图，生成不会随 AI 发布自动触发。新 AI 发布协议同时提供 description 与 prompt，完善策略集中于 `wechat-moments-image-prompt.ts`，只取动态材料与作者及材料中点名人物的资料，不读取私聊；后续 AI 历史与互动材料剔除图片文件引用。旧 descriptions 在读取时迁移，写入严格校验 items，不在读取时改动宿主元数据。

配图任务归属固定动态与图片位置，复用朋友圈任务状态和取消能力。草稿图片任务由发布页持有，单图页只提交当前槽位；关闭单图页、切到信息流或 Home 都不丢失已收到的结果。Home、关闭继续；退出微信、切帐号或聊天取消本地关联，Hub 已提交任务仍可能保存资产。只关联返回的第一张图，关联失败明确提示图片仍在图库；选图、生成均保留正文、评论和其他图片。图片草稿与选图页面各自维护生命周期，页面卸载后不更新本地状态。

朋友圈的本次用户指引由 AI 起草页和参与人物页各自持有，起草页先选作者再填指引，重写时保留原稿直至用户确认替换，评论页先列出参与人物，候选超过 5 人才显示搜索框，指引放在列表下方，底部操作在生成和保存期间让位给任务栏；提交至 moments service 后 trim 并随 generation 输入快照固定。`wechat-moments-prompt.ts` 在 system prompt 中将本次指引与人物长期指导分别标注，空白指引不增加提示词片段；它只能调整内容方向，不修改协议与参与范围。指引不进入持久化模型，页面保留失败重试输入。

# Brand customizer / 品牌定制

## Summary

Replaces the DeepSeek Harness brand surfaces with your own logo and text, and
lets you preview every change on the live interface before it is saved.

## Install

Requires DeepSeek Harness `^0.3.0-rc.2`. No build step, no dependencies.

1. Open **Plugins** → **Add plugin**.
2. Paste the install spec and confirm:

   ```
   git+https://github.com/shownbb/dsh-brand-customizer.git
   ```

3. Open this bundle's page; the **Brand customizer** editor sits directly
   below its description.

Updates arrive through **Update** on the same Plugins page (Git source). If a
local directory copy of the same package is installed first, remove that
bundle before installing this one — the installer refuses a second copy of
`@local/dsh-brand-customizer`.

Brand values are stored in the profile, not in this package: installing,
updating or reinstalling never loses them, and a fresh install shows the
shipped DeepSeek Harness brand until you apply your own.

## What it changes

| Surface | Field |
|---|---|
| Sidebar brand mark, expanded row and collapsed rail | Sidebar logo |
| Sidebar brand word | Brand text — **letters only**: font, size, weight and colour stay exactly as Harness has them |
| The suffix after the word (the HARNESS badge) | Style: original badge (shipped font and background), plain text, text on a background, or hidden; editable letters for the text styles |
| Blank-home hero mark in the conversation | Hero logo |
| Blank-home headline (`探索未至之境`) | Home headline — replaced through styling, so the original font, size and colour are kept and the preview badge stays |
| Click-triggered whale animation on the blank home | Removed: the shipped animation layer is shadowed by a pass-through |
| Tray tooltip, welcome window and About box | Product name, patched in place inside `app.asar` (same file size, backed up, restart DSH to see it, up to 16 bytes) |
| Browser tab, window and taskbar title | Page title, with an option that replaces the product wording everywhere the shell projects it (window caption, taskbar hover, tab) while keeping the session title in front; tab icon |
| Desktop / system tray icon | Desktop icon file (`.ico`, or any image, wrapped to `.ico`) |

A surface you leave empty keeps the shipped artwork, so an untouched profile
looks exactly as it did before this bundle was installed.

## How to use

1. Open **Plugins** and open this bundle's page.
2. Edit the fields in **Brand customizer**:
   - **Sidebar logo / Hero logo / Tab icon**: choose a PNG, WebP, JPEG or SVG
     (raster images over 512 px are scaled down, up to 2 MB).
   - **Brand text**: type the word. Nothing but the characters changes — the
     font, size, weight and colour are the shell's own.
   - **Suffix style**: keep the original HARNESS badge, or switch to plain
     text / text on a background (with your own letters) or hide it.
   - **Desktop icon**: choose an `.ico`, or an image that is wrapped into one.
3. Press **Preview**. The change appears immediately on the real sidebar, the
   blank-home hero and the browser tab, and stays until you decide.
4. Press **Apply** to keep it, or **Cancel** to restore the shipped brand.
   **Restore default** empties every field and previews the shipped brand.

Values are written to this profile's configuration and survive a restart.
Previews are not saved: reloading the page discards an unconfirmed preview.

### Desktop icon

Applying writes `tray.ico` in the running installation's `resources` folder
(and `icon.png` when the icon carries a PNG) and repoints every desktop and
Start Menu shortcut that aims at `DeepSeek Harness.exe` at that file, after
saving the shipped files as `*.dsh-brand-backup` next to them. **The shortcuts
change immediately; restart DSH** to see the tray, which reads its icon once
at startup. **Restore default** then **Apply** puts the shipped files and the
recorded shortcut icon locations back, and removes the backups.

## Limitations

- **The shell product name has a byte budget.** It is patched in place inside
  `app.asar` at byte-identical length, so the value must fit the shipped
  string: 16 UTF-8 bytes (about 16 latin characters or 5 CJK characters).
  The plugin refuses longer values, refuses to write when the executable's
  integrity fuse is on, and restores the original bytes when the bundle is
  disabled or the field is cleared; a DSH update replaces the archive, and the
  plugin re-applies the setting on the next start.
- **The system icons are out of reach.** The taskbar button and the executable
  icon come from the signed executable itself; a plugin cannot change them at
  runtime, and the running file is locked by Windows. The tray icon, the About
  artwork **and the desktop / Start Menu shortcut icons** are affected instead:
  the shortcuts are repointed at the configured icon without touching the
  executable, so its signature stays valid.
- **The conversation's assistant avatar** is not a slottable surface and is
  not changed.
- **The brand word carries letters only.** The shipped wordmark is artwork;
  once you type a word it is rendered as text in the shell's own font and
  size, which is why no font or size controls exist.
- **The headline is replaced through styling.** The shipped headline has no
  extension point, so a configured headline is swapped in by a stylesheet
  scoped to the hero row: the original text is dropped and the new words take
  the group's own font, size and colour, with the preview badge untouched.
  The selector is structural and may need following up after a DSH upgrade.
  A headline or a hero logo also replaces the animated hero fish with a
  static mark.
- Custom tab titles are truncated at 200 characters.
- An installation folder that is not writable by your account rejects the
  desktop icon write; the editor reports it and nothing else changes.

## Uninstall

Removing or disabling this bundle releases every seat it took, and the
shipped brand returns. Saved values stay in the profile configuration until
you clear them with **Restore default**.

---

## 中文说明

把 DeepSeek Harness 的品牌换成你自己的 Logo 与文字，并在正式保存前先在真实界面上预览效果。

### 安装

需要 DeepSeek Harness `^0.3.0-rc.2`；无需构建、无依赖。

1. 打开 **插件** → **添加插件**。
2. 粘贴安装规格并确认：

   ```
   git+https://github.com/shownbb/dsh-brand-customizer.git
   ```

3. 打开本插件详情页，描述下方就是「品牌定制」编辑区。

更新：同一插件页对本 bundle 提供 **更新**（Git 来源）。若先装过同名的本地目录版本，请先移除那个 bundle——安装器拒绝同名的第二份 `@local/dsh-brand-customizer`。

品牌配置保存在 profile 里、不在本包内：安装、更新、重装都不会丢配置；全新安装在你应用自己的品牌之前，显示的是官方 DeepSeek Harness 品牌。

### 可修改的位置

| 位置 | 对应字段 |
|---|---|
| 侧栏品牌图标（展开行与折叠栏） | 侧栏 Logo |
| 侧栏品牌文字 | **只改字母**：字体、字号、字重、颜色全部保持 Harness 原样 |
| 品牌文字后面的后缀（HARNESS 徽标） | 样式：原版徽标（字体与背景与原版一致）／纯文字／带背景文字／不显示；文字类样式可自定义字母 |
| 对话区空白会话首页的品牌标 | 首页 Logo |
| 首页标语（原「探索未至之境」） | 首页标语——通过样式替换实现，字体、字号、颜色与原版一致，「预览版」徽标保留 |
| 首页点击空白处触发的鲸鱼动画 | 已移除：官方动画图层被本插件的透传图层遮蔽 |
| 托盘悬停提示、欢迎窗口、「关于」 | 产品名：原位替换 `app.asar`（文件大小不变、自动备份，重启 DSH 生效，最多16字节） |
| 浏览器标签页 / 窗口标题 / 任务栏文字 | 页面标题，附带一个开关：开启后会把窗口标题、任务栏悬停提示与标签页里的产品字样一并替换（会话标题保留在前面），标签页图标 |
| 桌面 / 托盘图标 | 桌面图标文件（`.ico`，或自动包裹成 `.ico` 的图片） |

留空的位置保持官方原样，未改动过的配置看起来和安装前完全一致。

### 使用方法

1. 打开「插件」页，进入本插件的详情页。
2. 修改字段：
   - **侧栏 Logo / 首页 Logo / 标签页图标**：选择 PNG、WebP、JPEG 或 SVG（超过 512 px 的位图自动缩放，单张 ≤2MB）。
   - **品牌文字**：输入文字即可，除字母外什么都不变——字体与字号就是界面本身的。
   - **后缀样式**：保持原版 HARNESS 徽标，或改成纯文字 / 带背景文字（可自定义字母），或不显示。
   - **桌面图标**：选 `.ico`，或选图片自动包裹成 `.ico`。
3. 点「预览效果」：改动立即显示在真实的侧栏、首页和标签页上。
4. 点「确认应用」保存，或「取消」恢复官方品牌；「恢复默认」清空全部字段并预览官方原样。

数值写入本配置文件，重启后仍然生效。预览不会自动保存：刷新页面会丢弃未确认的预览。

### 桌面图标

确认应用时会把 `tray.ico` 写入当前安装目录的 `resources` 文件夹（图标内含 PNG 时同时更新 `icon.png`），并把桌面与开始菜单中所有指向 `DeepSeek Harness.exe` 的快捷方式图标改成这个文件；写入前先备份同目录下的原文件为 `*.dsh-brand-backup`。**快捷方式立即生效，托盘需重启 DSH**（托盘图标只在启动时读取一次）。「恢复默认」+「确认应用」会还原官方文件与备份的快捷方式图标位置，并删除备份。

### 限制

- **外壳产品名有字节上限**：它以等长原位替换的方式写进 `app.asar`，因此必须放得进原字符串——16 个 UTF-8 字节（约16个英文字符或5个汉字）。超长会被拒绝；可执行文件的完整性校验开关打开时也会拒绝写入；清空字段或禁用插件会还原原始字节；DSH 升级会覆盖安装包，插件会在下次启动时重新应用。
- **系统级图标无法修改**：任务栏按钮与 exe 图标来自带签名的可执行文件本身，插件运行时无法更改，且运行中的文件被 Windows 锁定；受影响的是托盘图标、「关于」图标，以及**桌面/开始菜单快捷方式图标**——快捷方式直接指向新图标，不碰 exe，签名不受影响。
- **对话中的助手头像**没有对应的扩展点，不在修改范围内。
- **品牌文字只承载字母**：官方字标是图片素材，一旦输入文字就以界面自身的字体与字号渲染，因此没有字体/字号控件。
- **首页标语通过样式替换实现**：官方标语没有扩展点，配置后用一段限定在首页标题行的样式隐藏原文，并以该行原有的字体、字号与颜色显示新文字，「预览版」徽标保持不变；选择器是结构性的，DSH 升级后可能需要跟进。填写标语或首页 Logo 后，首页那条会动的鱼标也会被替换为静态图。
- 页面标题超过 200 字会被截断。
- 安装目录不可写时，桌面图标写入会被拒绝并在编辑页提示，其他改动不受影响。

### 卸载

删除或禁用本插件后，它占用的所有位置会自动交还，官方品牌随之恢复；已保存的数值会留在配置文件中，可用「恢复默认」清除。

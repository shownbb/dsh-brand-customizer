/**
 * Brand customizer client half: the three brand seats this bundle takes, and
 * the editor page that previews a draft on the live interface before it is
 * written to the profile.
 *
 * Seats register only while a value is configured, and at a priority below
 * the shipped occupants — the official build owns `sidebar.brand.mark` and
 * `sidebar.brand.name` at priority 0, and a second registration at the same
 * rank throws — so an untouched profile keeps the shipped artwork exactly as
 * it is. The draft lives here; the Host keeps the saved values, which the
 * settings mirror delivers through `configForms`.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-brand-customizer',
  factory(require) {
    const React = require('react');
    const { createElement: h, useEffect, useSyncExternalStore } = React;

    /** Host profile entry id this bundle's patch declares. */
    const ENTRY = 'brand-customizer';
    /** Bundle package name: the `plugins.bundle.config` key. */
    const PACKAGE = '@local/dsh-brand-customizer';
    /** Locale namespace of this plugin's own copy. */
    const NS = 'brandCustomizer';
    /** Rank below the shipped brand occupants; the lowest live entry renders. */
    const PRIORITY = -100;
    /** Longest edge an uploaded raster logo keeps. */
    const MAX_EDGE = 512;
    /** Largest uploaded file the editor accepts. */
    const MAX_SOURCE = 2 * 1024 * 1024;
    /** Largest generated data URL the profile configuration stores. */
    const MAX_DATA_URL = 600000;

    /** Every configurable field, in the order the form writes them. */
    const FIELDS = ['sidebarMark', 'sidebarName', 'suffixStyle', 'suffixText', 'heroMark', 'heroHeadline', 'favicon', 'title', 'syncTitle', 'desktopIcon', 'shortcutName', 'shellProduct'];
    /** The value that means "use the shipped artwork" for every surface. */
    const EMPTY = Object.freeze({
      sidebarMark: '', sidebarName: '', suffixStyle: 'original', suffixText: 'HARNESS',
      heroMark: '', heroHeadline: '', favicon: '', title: '', syncTitle: true,
      desktopIcon: '', shortcutName: '', shellProduct: '',
    });

    /** Suffix styles the editor offers; `original` is the shipped badge. */
    const SUFFIX_STYLES = ['original', 'text', 'pill', 'none'];
    /**
     * Byte budget of the shell's own product name. The archive is patched at
     * byte-identical length, so a longer brand cannot be written; the Host
     * refuses it too, this only makes the limit visible before saving.
     */
    const SHELL_PRODUCT_MAX_BYTES = 16;

    /* ------------------------------------------------------------------ store */

    const listeners = [];
    /**
     * Observe the shared brand view.
     * @param listener - called after every view change.
     * @returns the disposer removing the listener.
     */
    function subscribe(listener) {
      listeners.push(listener);
      return () => {
        const at = listeners.indexOf(listener);
        if (at !== -1) listeners.splice(at, 1);
      };
    }

    /** Emit a change to every listener. */
    function emit() {
      for (const listener of listeners.slice()) listener();
    }

    const model = {
      status: 'loading',   // loading | ready | unavailable
      writable: false,
      committed: EMPTY,    // saved profile values
      draft: EMPTY,        // what the editor edits and a preview shows
      dirty: false,
      preview: false,
      saving: false,
      error: null,         // locale key of the last failure
    };

    /** The immutable view every React seat reads. */
    let view = makeView();

    /**
     * Build the published view from the mutable model.
     * @returns the view snapshot returned by `useBrand`.
     */
    function makeView() {
      return {
        status: model.status,
        writable: model.writable,
        dirty: model.dirty,
        preview: model.preview,
        saving: model.saving,
        error: model.error,
        committed: model.committed,
        draft: model.draft,
        /** The values the live interface shows right now. */
        effective: model.preview ? model.draft : model.committed,
      };
    }

    /**
     * Apply a patch and publish the new view.
     * @param patch - fields to replace on the model.
     */
    function update(patch) {
      Object.assign(model, patch);
      view = makeView();
      emit();
    }

    /**
     * React seat over the shared view.
     * @returns the current view.
     */
    function useBrand() {
      return useSyncExternalStore(subscribe, () => view);
    }

    /**
     * Fold one settings snapshot into the model.
     * @param form - this entry's configuration form.
     */
    function syncForm(form) {
      const snapshot = form.getSnapshot();
      const raw = snapshot.value;
      const source = raw !== undefined && raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
      const committed = { ...EMPTY };
      for (const field of FIELDS) {
        if (source[field] !== undefined && source[field] !== null) committed[field] = source[field];
      }
      const patch = {
        status: snapshot.status,
        writable: snapshot.writable === true,
        committed,
      };
      // While a preview or an unsaved edit is on screen the draft stays put;
      // the mirror only re-seeds it when the editor is at rest.
      if (!model.preview && !model.dirty) patch.draft = committed;
      update(patch);
      // A saved or restored title must reach the window even when the shell
      // never rewrites it on its own.
      syncWindowTitle();
    }

    /* ------------------------------------------------------- tab title & icon */

    /**
     * The tab as this page loaded it, captured once before the first change and
     * never discarded, so every later restore has something to return to.
     */
    let baseline = null;

    /**
     * Capture the tab to restore once, before the first change. When the Host
     * rewrote the document it left the shipped values on the elements, so a
     * restore after a reload still reaches the shipped brand rather than the
     * one this page loaded with.
     */
    function captureBaseline() {
      if (baseline !== null) return;
      const heading = document.querySelector('title');
      const shippedTitle = heading === null ? null : heading.getAttribute('data-dsh-brand-original');
      baseline = {
        title: shippedTitle !== null && shippedTitle !== '' ? shippedTitle : document.title,
        icons: Array.from(document.querySelectorAll('link[rel~="icon"]')).map((link) => ({
          link,
          href: link.getAttribute('data-dsh-brand-original-href') ?? link.getAttribute('href'),
        })),
      };
    }

    /** Put the captured icon links back; the title is owned by the window-title sync. */
    function restoreTabIcons() {
      if (baseline === null) return;
      for (const { link, href } of baseline.icons) if (href !== null) link.setAttribute('href', href);
    }

    /**
     * Show the configured tab icon, or the captured baseline when none is set.
     * Driven by the effective values, so a preview, an apply and a restore all
     * land on the same code. The title is deliberately left to the window-title
     * sync below — one writer per surface keeps them from fighting.
     * @param values - the tab values in force now.
     */
    function syncTab(values) {
      if (values.favicon) {
        captureBaseline();
        for (const { link } of baseline.icons) link.setAttribute('href', values.favicon);
      } else {
        restoreTabIcons();
      }
      syncWindowTitle();
    }

    /* ------------------------------------------------- window / taskbar title */

    /**
     * The product title this page loaded with: the shipped text the Host left
     * on `<title>`, or the document title before anything rewrote it.
     */
    let shippedTitle = null;
    /** Set while the title observer runs, so a disabled sync can be detected. */
    let titleSyncing = false;
    /** Set when this plugin writes the title itself, so its own write is not "corrected". */
    let ourTitleWrite = false;

    /**
     * Resolve the shipped product title once.
     * @returns the text the shell projects when no custom title is set.
     */
    function readShippedTitle() {
      if (shippedTitle !== null) return shippedTitle;
      try {
        const heading = document.querySelector('title');
        const original = heading === null ? null : heading.getAttribute('data-dsh-brand-original');
        const raw = original !== null && original.trim() !== '' ? original : document.title;
        // A late activation can catch `session — product`; only the part after
        // the last separator is the product wording this plugin swaps.
        const at = raw.lastIndexOf(' — ');
        shippedTitle = at === -1 ? raw : raw.slice(at + 3);
      } catch (_error) {
        shippedTitle = document.title;
      }
      return shippedTitle;
    }

    /**
     * Split a projected title into its session part and its product part.
     * @param current - the document title.
     * @returns the head (empty when there is no session) and the product.
     */
    function splitTitle(current) {
      const at = current.lastIndexOf(' — ');
      return at === -1 ? { head: '', product: current } : { head: current.slice(0, at), product: current.slice(at + 3) };
    }

    /**
     * Write the title as this plugin. The flag tells the observer the next
     * mutation is ours, so a title this plugin set is never corrected back —
     * which is what keeps the page-title field working while the window switch
     * is off, without ever touching the session part.
     * @param text - the title to set.
     */
    function setTitle(text) {
      if (document.title === text) return; // no mutation, so no flag left behind
      ourTitleWrite = true;
      document.title = text;
    }

    /**
     * Rewrite the shell's own title projection — `dsh-client-ui-layout` sets
     * `document.title` to `session — productTitle` after this plugin's index
     * rewrite, which is what the window caption, the taskbar hover text and
     * the tab all show. Only the product wording is swapped, so a session whose
     * own title happens to contain the custom text is never corrupted. The bare
     * title always carries the custom text; a session title keeps the shipped
     * wording unless the switch asks for the replacement there too.
     */
    function syncWindowTitle() {
      if (!titleSyncing) return;
      const values = view.effective;
      const custom = typeof values.title === 'string' ? values.title.trim() : '';
      const shipped = readShippedTitle();
      const { head, product } = splitTitle(document.title);
      const inSession = head !== '';
      const want = inSession && values.syncTitle === false
        ? shipped
        : (custom !== '' ? custom : shipped);
      if (product === want) return;
      setTitle(head === '' ? want : `${head} — ${want}`);
    }

    /**
     * Put the shipped wording back and drop the custom tab icon, keeping any
     * session title in front. Runs when the plugin unloads, so disabling it
     * leaves the window, taskbar and tab exactly as DSH had them.
     */
    function restoreShippedTitle() {
      try {
        const shipped = readShippedTitle();
        const { head, product } = splitTitle(document.title);
        const customs = [view.committed.title, view.draft.title]
          .map((value) => (typeof value === 'string' ? value.trim() : ''));
        if (product !== shipped && customs.includes(product)) {
          setTitle(head === '' ? shipped : `${head} — ${shipped}`);
        }
        // The tab icon goes back with the wording: custom branding with
        // nothing left to change it would outlive the bundle.
        restoreTabIcons();
      } catch (_error) { /* the document may already be gone */ }
    }

    /**
     * Watch the `<title>` element and reapply the wording every time the shell
     * rewrites it. Returns its disposer.
     * @returns the cleanup for this effect.
     */
    function installTitleSync() {
      try {
        const heading = document.querySelector('title');
        if (heading === null || typeof MutationObserver === 'undefined') return () => {};
        readShippedTitle();
        titleSyncing = true;
        const observer = new MutationObserver(() => {
          if (ourTitleWrite) {
            ourTitleWrite = false;
            return;
          }
          syncWindowTitle();
        });
        observer.observe(heading, { childList: true, characterData: true, subtree: true });
        syncWindowTitle();
        return () => {
          titleSyncing = false;
          observer.disconnect();
          restoreShippedTitle();
        };
      } catch (_error) {
        return () => {};
      }
    }

    /* ------------------------------------------------------------- image input */

    /**
     * Build a keyed error the renderer localizes.
     * @param key - suffix under the `error.` namespace.
     * @returns an error carrying that key.
     */
    function keyed(key) {
      const error = new Error(key);
      error.brandKey = key;
      return error;
    }

    /**
     * Read one chosen image into a storable data URL, scaling raster images
     * down so the profile configuration stays small.
     * @param file - the file the picker produced.
     * @returns the data URL to store.
     */
    async function readImage(file) {
      if (!file || !/^image\//.test(file.type)) throw keyed('imageType');
      if (file.size > MAX_SOURCE) throw keyed('imageSourceTooBig');
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(keyed('imageReadFailed'));
        reader.readAsDataURL(file);
      });
      if (file.type === 'image/svg+xml') {
        if (dataUrl.length > MAX_DATA_URL) throw keyed('imageTooBig');
        return dataUrl;
      }
      const image = await new Promise((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(keyed('imageReadFailed'));
        element.src = dataUrl;
      });
      const longest = Math.max(image.naturalWidth || 0, image.naturalHeight || 0);
      if (longest <= MAX_EDGE) {
        if (dataUrl.length > MAX_DATA_URL) throw keyed('imageTooBig');
        return dataUrl;
      }
      const scale = MAX_EDGE / longest;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round((image.naturalWidth || MAX_EDGE) * scale));
      canvas.height = Math.max(1, Math.round((image.naturalHeight || MAX_EDGE) * scale));
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const scaled = canvas.toDataURL('image/png');
      if (scaled.length > MAX_DATA_URL) throw keyed('imageTooBig');
      return scaled;
    }

    /**
     * Read one file or blob as a data URL.
     * @param blob - the bytes to read.
     * @returns the data URL.
     */
    function blobToDataUrl(blob) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(keyed('imageReadFailed'));
        reader.readAsDataURL(blob);
      });
    }

    /**
     * Wrap one PNG in the single-entry ICO container Windows reads: a 6-byte
     * header, one 16-byte directory entry, then the PNG itself (Vista and later
     * accept a PNG-compressed entry, which is how every icon here is built).
     * @param png - the PNG bytes.
     * @returns the ICO bytes.
     */
    function wrapPngInIco(png) {
      const out = new Uint8Array(22 + png.length);
      const view = new DataView(out.buffer);
      view.setUint16(0, 0, true);    // reserved
      view.setUint16(2, 1, true);    // type: icon
      view.setUint16(4, 1, true);    // one image
      out[6] = 0;                    // width: 0 means 256
      out[7] = 0;                    // height: 0 means 256
      out[8] = 0;                    // palette count
      out[9] = 0;                    // reserved
      view.setUint16(10, 1, true);   // colour planes
      view.setUint16(12, 32, true);  // bits per pixel
      view.setUint32(14, png.length, true);
      view.setUint32(18, 22, true);  // image offset
      out.set(png, 22);
      return out;
    }

    /**
     * Read one chosen file into the ICO the desktop icon needs: an `.ico` is
     * taken as it is, anything else is drawn to a 256px PNG and wrapped.
     * @param file - the file the picker produced.
     * @returns the ICO data URL to store.
     */
    async function readDesktopIcon(file) {
      if (!file) throw keyed('imageType');
      if (file.size > MAX_SOURCE) throw keyed('imageSourceTooBig');
      const isIco = file.type === 'image/x-icon' || file.type === 'image/vnd.microsoft.icon' || /\.ico$/i.test(file.name);
      if (isIco) {
        // A renamed PNG would sail through and break the tray until a restore,
        // so the container itself is checked before anything is stored.
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (bytes.length < 6 || bytes[0] !== 0 || bytes[1] !== 0 || bytes[2] !== 1 || bytes[3] !== 0) {
          throw keyed('iconType');
        }
        const raw = await blobToDataUrl(file);
        if (raw.length > MAX_DATA_URL) throw keyed('imageTooBig');
        return raw;
      }
      if (!/^image\//.test(file.type)) throw keyed('imageType');
      const source = await blobToDataUrl(file);
      const image = await new Promise((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(keyed('imageReadFailed'));
        element.src = source;
      });
      const edge = 256;
      const scale = Math.min(1, edge / Math.max(image.naturalWidth || edge, image.naturalHeight || edge));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round((image.naturalWidth || edge) * scale));
      canvas.height = Math.max(1, Math.round((image.naturalHeight || edge) * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      const pngBlob = await new Promise((resolve, reject) => {
        canvas.toBlob((blob) => (blob === null ? reject(keyed('imageReadFailed')) : resolve(blob)), 'image/png');
      });
      const png = new Uint8Array(await pngBlob.arrayBuffer());
      const ico = await blobToDataUrl(new Blob([wrapPngInIco(png)], { type: 'image/x-icon' }));
      if (ico.length > MAX_DATA_URL) throw keyed('imageTooBig');
      return ico;
    }

    /* ---------------------------------------------------------------- actions */

    /** This entry's configuration form, bound once the Client activates. */
    let form = null;

    /**
     * Edit one draft field.
     * @param field - the configuration field.
     * @param value - the new draft value.
     */
    function setField(field, value) {
      update({ draft: { ...model.draft, [field]: value }, dirty: true, error: null });
    }

    /** Show the draft on the live interface and in this tab. */
    function startPreview() {
      update({ preview: true, error: null });
    }

    /** Drop the draft and put the live interface and tab back. */
    function cancelPreview() {
      update({ preview: false, dirty: false, draft: model.committed, error: null });
    }

    /** Preview the shipped brand everywhere, ready to be applied. */
    function resetToDefault() {
      update({ draft: { ...EMPTY }, dirty: true, preview: true, error: null });
    }

    /**
     * Write every changed field to the profile configuration.
     * @returns whether the Host accepted the write.
     */
    async function confirm() {
      const ops = FIELDS
        .filter((field) => model.draft[field] !== model.committed[field])
        .map((field) => ({ op: 'set', path: [field], value: model.draft[field] }));
      if (ops.length === 0) {
        update({ preview: false, dirty: false, draft: model.committed, error: null });
        return true;
      }
      if (form === null) {
        update({ error: 'unavailable' });
        return false;
      }
      update({ saving: true, error: null });
      let accepted = false;
      try {
        accepted = await form.mutate(ops);
      } catch (_error) {
        accepted = false;
      }
      if (!accepted) {
        update({ saving: false, error: 'saveFailed' });
        return false;
      }
      // The mirror folds the settled view in before `mutate` resolves; the
      // optimistic copy only covers a mirror that has not caught up yet. The
      // tab follows the effective values, so it needs no separate step here.
      const saved = { ...model.draft };
      // A notice raised while the save ran (a dropped image) stays until the
      // next action clears it; every other outcome starts clean.
      update({
        saving: false,
        preview: false,
        dirty: false,
        committed: saved,
        draft: saved,
        error: model.error === 'imageDropped' ? model.error : null,
      });
      return true;
    }

    /* ------------------------------------------------------------------ copy */

    /** Simplified-Chinese copy for this plugin's own surfaces. */
    const zh = {
      'status.loading': '正在读取已保存的品牌设置…',
      'status.unavailable': '当前环境未提供品牌配置，无法读取已保存的设置。',
      'status.unconfigured': '尚未配置：当前显示官方品牌。',
      'status.saved': '已保存到本配置。',
      'status.previewing': '预览中，尚未保存',
      'status.readOnly': '此配置被更高层覆盖，只能预览，无法保存。',
      'section.sidebar': '侧栏品牌',
      'section.editor': '品牌定制',
      'section.hero': '对话区首页品牌标',
      'field.headline': '首页标语（原「探索未至之境」）',
      'placeholder.headline': '留空则使用官方标语',
      'hint.headline': '官方标语没有扩展点，这里通过样式替换实现：文字沿用原字体、字号与颜色，「预览版」徽标保留。填写标语或首页 Logo 后，首页那条会动的鱼标也会被替换为静态图。',
      'mock.headline': '探索未至之境',
      'section.tab': '浏览器标签页',
      'section.desktop': '桌面图标',
      'field.logo': 'Logo 图片',
      'field.brandName': '品牌文字',
      'field.suffixStyle': '后缀样式（品牌文字后面的部分）',
      'field.suffixText': '后缀文字',
      'field.desktopIcon': '桌面 / 托盘图标文件',
      'field.shortcutName': '快捷方式名称（桌面 + 开始菜单）',
      'placeholder.shortcutName': '留空则跟随页面标题',
      'placeholder.shortcutNameNoIcon': '先设置桌面图标才能改名',
      'suffix.original': '原版 HARNESS 徽标（字体与背景与原版一致）',
      'suffix.text': '纯文字',
      'suffix.pill': '带背景文字',
      'suffix.none': '不显示',
      'field.title': '页面标题',
      'field.syncTitle': '会话标题里也替换产品名（DeepSeek Harness 字样）',
      'hint.syncTitle': '自定义标题始终显示在标签页和无会话的窗口标题里。勾选后，打开会话时窗口标题与任务栏悬停文字中的 DeepSeek Harness 字样也会换成自定义标题（会话名保留在前面）；不勾选则会话标题保持 DSH 默认字样。',
      'placeholder.brandName': '例如：DeepSeek',
      'placeholder.title': '留空则使用默认标题',
      'action.preview': '预览效果',
      'action.apply': '确认应用',
      'action.cancel': '取消',
      'action.reset': '恢复默认',
      'action.choose': '选择图片',
      'action.clear': '清除',
      'action.useSidebarLogo': '使用侧栏 Logo',
      'action.saving': '保存中…',
      'mock.defaultName': '品牌文字',
      'mock.hero': '首页品牌标预览',
      'mock.sidebar': '侧栏预览',
      'mock.tab': '标签页预览',
      'hint.flow': '先点「预览效果」在真实界面与标签页查看，再点「确认应用」保存；「取消」恢复原样。预览不会自动保存，刷新页面即丢失。',
      'hint.brandName': '只改字母：字体、字号、字重与颜色保持 Harness 原样；留空则显示官方字标。',
      'hint.desktop': '写入安装目录的 tray.ico（并同步 icon.png），并把桌面与开始菜单里指向本程序的快捷方式图标一并改掉：快捷方式立即生效，托盘需重启 DSH。快捷方式的名称也会一起改（留空跟随页面标题），原名会记录以便还原；若已把快捷方式固定到任务栏，改名后可能需要重新固定一次。首次写入自动备份原文件，「恢复默认」+「确认应用」全部还原。写入失败会记入日志，上方状态只表示配置已保存。运行中任务栏按钮与 exe 图标来自可执行文件，插件无法修改。',
      'desktop.configured': '已配置自定义桌面图标',
      'desktop.none': '未配置：使用安装目录原图标',
      'section.shell': '托盘与外壳文字',
      'field.shellProduct': '托盘 / 欢迎页 / 关于 里的产品名',
      'placeholder.shellProduct': '留空保持当前产品名',
      'hint.shellProduct': '原位替换安装包 app.asar 里的产品名（文件大小不变、已备份可还原）：托盘悬停提示、欢迎窗口与「关于」都会跟着变；需重启 DSH 生效。外壳只允许 {max} 字节——英文约16字符、中文约5字。写入失败只记入日志，上方状态只表示配置已保存。',
      'error.shellProductTooLong': '外壳产品名最多 {max} 字节，当前 {bytes} 字节，请缩短。',
      'hint.image': '支持 PNG、WebP、JPEG、SVG；超过 512 px 的位图会自动缩放，单张不超过 2 MB。',
      'error.imageType': '只能选择图片文件（PNG、WebP、JPEG、SVG 等）。',
      'error.iconType': '这不是有效的 .ico 文件（必须是 ICO 容器），请重新选择。',
      'error.imageSourceTooBig': '图片超过 2 MB，请先压缩后再试。',
      'error.imageTooBig': '图片处理后仍过大，请换一张更小或更简单的图。',
      'error.imageReadFailed': '图片读取失败，请换一张图片重试。',
      'error.imageDropped': '保存进行中，这张图片没有写入，请重新选择。',
      'error.saveFailed': '保存失败：配置未被接受，请重试。',
      'error.unavailable': '配置服务尚未就绪，请稍后重试。',
    };

    /** English copy for this plugin's own surfaces. */
    const en = {
      'status.loading': 'Reading the saved brand settings…',
      'status.unavailable': 'This profile does not expose brand settings, so saved values cannot be read.',
      'status.unconfigured': 'Nothing configured: the shipped brand is showing.',
      'status.saved': 'Saved to this profile.',
      'status.previewing': 'Previewing, not saved yet',
      'status.readOnly': 'A higher layer overrides this configuration; preview only.',
      'section.sidebar': 'Sidebar brand',
      'section.editor': 'Brand customizer',
      'section.hero': 'Blank-home hero mark',
      'field.headline': 'Home headline (shipped: "Into the Unknown")',
      'placeholder.headline': 'Empty keeps the shipped headline',
      'hint.headline': 'The shipped headline has no extension point, so its text is replaced through styling: font, size and colour stay the original ones and the preview badge stays. A headline or a hero logo also replaces the animated fish on the blank home with a static mark.',
      'mock.headline': 'Into the Unknown',
      'section.tab': 'Browser tab',
      'section.desktop': 'Desktop icon',
      'field.logo': 'Logo image',
      'field.brandName': 'Brand text',
      'field.suffixStyle': 'Suffix style (after the brand word)',
      'field.suffixText': 'Suffix text',
      'field.desktopIcon': 'Desktop and tray icon file',
      'field.shortcutName': 'Shortcut name (desktop and Start Menu)',
      'placeholder.shortcutName': 'Empty follows the page title',
      'placeholder.shortcutNameNoIcon': 'Set a desktop icon first to rename',
      'suffix.original': 'Original HARNESS badge (font and background as shipped)',
      'suffix.text': 'Plain text',
      'suffix.pill': 'Text on a background',
      'suffix.none': 'Hidden',
      'field.title': 'Page title',
      'field.syncTitle': 'Replace the product name in session titles too',
      'hint.syncTitle': 'The custom title always shows on the tab and in the window title with no session open. Checked, opening a session also replaces the DeepSeek Harness wording in the window and taskbar title (the session name stays in front); unchecked, session titles keep the DSH default wording.',
      'placeholder.brandName': 'For example: DeepSeek',
      'placeholder.title': 'Empty keeps the built title',
      'action.preview': 'Preview',
      'action.apply': 'Apply',
      'action.cancel': 'Cancel',
      'action.reset': 'Restore default',
      'action.choose': 'Choose image',
      'action.clear': 'Clear',
      'action.useSidebarLogo': 'Use the sidebar logo',
      'action.saving': 'Saving…',
      'mock.defaultName': 'Brand text',
      'mock.hero': 'Hero mark preview',
      'mock.sidebar': 'Sidebar preview',
      'mock.tab': 'Tab preview',
      'hint.flow': 'Press Preview to see the change on the live interface and in this tab, then Apply to keep it or Cancel to restore the shipped brand. A preview is not saved: reloading discards it.',
      'hint.brandName': 'Letters only: font, size, weight and colour stay exactly as Harness has them. Leave it empty to keep the shipped wordmark.',
      'hint.desktop': 'Writes tray.ico in the installation folder (and icon.png alongside it) and repoints the desktop and Start Menu shortcuts at it: the shortcuts change at once, the tray after a DSH restart. The shortcuts are renamed too — empty follows the page title — and their original names are recorded; one pinned to the taskbar may need re-pinning. The first write backs up the shipped files, and Restore default followed by Apply puts everything back. A failed write is logged; the status above only reports that the setting is saved. The running taskbar button and the executable icon come from the executable and cannot be changed by a plugin.',
      'desktop.configured': 'A custom desktop icon is configured',
      'desktop.none': 'Not configured: the installed icon is in use',
      'section.shell': 'Tray and shell text',
      'field.shellProduct': 'Product name in the tray, welcome window and About box',
      'placeholder.shellProduct': 'Empty keeps the current name',
      'hint.shellProduct': 'Replaces the product name inside the installed app.asar in place — same file size, backed up and reversible — so the tray hover text, the welcome window and the About box follow. Restart DSH to see it. The shell allows {max} bytes: about 16 latin characters or 5 CJK characters. A failed write is logged; the status above only reports that the setting is saved.',
      'error.shellProductTooLong': 'The shell product name allows {max} bytes, this one is {bytes}; shorten it.',
      'hint.image': 'PNG, WebP, JPEG and SVG are accepted; raster images over 512 px are scaled down, up to 2 MB each.',
      'error.imageType': 'Choose an image file (PNG, WebP, JPEG, SVG, …).',
      'error.iconType': 'That is not a valid .ico file (an ICO container is required). Choose another file.',
      'error.imageSourceTooBig': 'The image is larger than 2 MB; compress it first.',
      'error.imageTooBig': 'The processed image is still too large; try a smaller or simpler one.',
      'error.imageReadFailed': 'The image could not be read; try another file.',
      'error.imageDropped': 'A save was in progress, so this image was not stored. Choose it again.',
      'error.saveFailed': 'Saving failed: the configuration refused the write. Try again.',
      'error.unavailable': 'The configuration service is not ready yet.',
    };

    /* --------------------------------------------------------------- widgets */

    const FIELD_STYLE = {
      background: 'var(--dsw-alias-bg-layer-1)',
      border: '1px solid var(--dsw-alias-border-l1)',
      borderRadius: 'var(--dsw-radius-md, 6px)',
      color: 'var(--dsw-alias-label-primary)',
      fontFamily: 'inherit',
      fontSize: '13px',
      padding: '8px 10px',
      width: '100%',
      boxSizing: 'border-box',
    };

    const BUTTON_STYLE = {
      background: 'transparent',
      border: '1px solid var(--dsw-alias-border-l2)',
      borderRadius: 'var(--dsw-radius-md, 6px)',
      color: 'var(--dsw-alias-label-primary)',
      cursor: 'pointer',
      fontFamily: 'inherit',
      fontSize: '13px',
      padding: '6px 12px',
    };

    const PRIMARY_STYLE = {
      ...BUTTON_STYLE,
      background: 'var(--dsw-alias-label-primary)',
      borderColor: 'var(--dsw-alias-label-primary)',
      color: 'var(--dsw-alias-bg-base)',
    };

    const DANGER_STYLE = {
      ...BUTTON_STYLE,
      color: 'var(--dsw-alias-state-error-primary)',
      borderColor: 'var(--dsw-alias-state-error-primary)',
    };

    const SECTION_STYLE = {
      background: 'var(--dsw-alias-bg-layer-1)',
      border: '1px solid var(--dsw-alias-border-l1)',
      borderRadius: '8px',
      display: 'flex',
      flexDirection: 'column',
      gap: '10px',
      padding: '12px 14px',
    };

    const LABEL_STYLE = {
      color: 'var(--dsw-alias-label-secondary)',
      display: 'flex',
      flexDirection: 'column',
      fontSize: '12px',
      gap: '6px',
    };

    const ROW_STYLE = {
      alignItems: 'center',
      display: 'flex',
      flexWrap: 'wrap',
      gap: '8px',
    };

    /**
     * Component-local styles: focus visibility for every control in the
     * editor. Rendered as an element so unmounting the page removes them.
     */
    const STYLE_CSS = [
      '.dshbc-focus:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary)); outline-offset: 2px; }',
      '.dshbc-file { position: relative; }',
      '.dshbc-file > input { position: absolute; left: 0; top: 0; width: 1px; height: 1px; opacity: 0; overflow: hidden; margin: 0; }',
      '.dshbc-file:has(input:focus-visible) { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary)); outline-offset: 2px; }',
    ].join('\n');

    /**
     * Merge the disabled treatment a host control shows; inline styles cannot
     * express `:disabled`, so the state travels in the style object.
     * @param style - the enabled style.
     * @param disabled - whether the control refuses interaction.
     * @returns the style to render.
     */
    function controlStyle(style, disabled) {
      return disabled ? { ...style, cursor: 'not-allowed', opacity: 0.45 } : style;
    }

    /**
     * The shipped HARNESS badge letterforms, copied verbatim from the
     * installed `BrandWordmark` artwork (MIT, DeepSeek) so the suffix keeps
     * exactly the font and background the original wordmark uses.
     */
    const SUFFIX_BADGE_PATHS = [
      'M132.848 8.93205H134.08V16.137H132.848V8.93205ZM136.5 8.93205H137.732V16.137H136.5V8.93205ZM133.365 13.024V11.99H137.193V13.024H133.365Z',
      'M140.397 14.432L140.672 13.453H143.202L143.532 14.432H140.397ZM140.287 16.137H139.055L141.277 8.93205H142.201L142.146 9.74605L140.947 13.915H140.969L140.287 16.137ZM145.039 16.137H143.741L143.07 13.948L143.081 13.937L141.871 9.74605L141.926 8.93205H142.817L145.039 16.137Z',
      'M146.846 8.93205H149.068C149.852 8.93205 150.443 9.11538 150.839 9.48205C151.235 9.84138 151.433 10.3327 151.433 10.956C151.433 11.22 151.396 11.4657 151.323 11.693C151.249 11.9204 151.125 12.1257 150.949 12.309C150.773 12.4924 150.531 12.65 150.223 12.782C149.922 12.9067 149.541 13.0057 149.079 13.079V13.321H146.846V12.639L148.023 12.485C148.631 12.4044 149.09 12.298 149.398 12.166C149.706 12.034 149.915 11.8764 150.025 11.693C150.135 11.5024 150.19 11.2934 150.19 11.066C150.19 10.6994 150.083 10.417 149.871 10.219C149.658 10.021 149.324 9.92205 148.87 9.92205H146.846V8.93205ZM146.395 8.93205H147.627V16.137H146.395V8.93205ZM151.917 16.093V16.137H150.366L149.024 14.322C148.87 14.1094 148.73 13.9407 148.606 13.816C148.481 13.684 148.345 13.5887 148.199 13.53C148.052 13.464 147.872 13.42 147.66 13.398C147.447 13.3687 147.176 13.3504 146.846 13.343V13.145H149.079C149.233 13.211 149.368 13.2844 149.486 13.365C149.61 13.4457 149.735 13.5447 149.86 13.662C149.992 13.7794 150.138 13.937 150.3 14.135L151.917 16.093Z',
      'M153.58 9.57005L153.591 8.93205H154.46L157.584 15.51V16.137H156.704L153.58 9.57005ZM158.024 16.137H156.968L156.88 8.93205H158.024V16.137ZM154.24 16.137H153.096V8.93205H154.152L154.24 16.137Z',
      'M159.963 8.93205H161.206V16.137H159.963V8.93205ZM160.095 9.96605V8.93205H164.858V9.96605H160.095ZM160.095 16.137V15.103H164.902V16.137H160.095ZM160.095 13.013V11.99H164.374V13.013H160.095Z',
      'M169.052 15.257C169.543 15.257 169.895 15.1654 170.108 14.982C170.328 14.7987 170.438 14.5457 170.438 14.223C170.438 14.047 170.405 13.8967 170.339 13.772C170.273 13.6474 170.152 13.5337 169.976 13.431C169.807 13.321 169.558 13.2147 169.228 13.112L168.491 12.881C167.846 12.6757 167.38 12.4044 167.094 12.067C166.808 11.7297 166.665 11.3007 166.665 10.78C166.665 10.428 166.76 10.1017 166.951 9.80105C167.142 9.50038 167.428 9.25838 167.809 9.07505C168.19 8.89172 168.663 8.80005 169.228 8.80005C169.631 8.80005 169.998 8.82938 170.328 8.88805C170.665 8.93938 171.039 9.01638 171.45 9.11905L171.274 10.175C170.834 10.0504 170.442 9.96238 170.097 9.91105C169.76 9.85238 169.463 9.82305 169.206 9.82305C168.737 9.82305 168.403 9.90738 168.205 10.076C168.007 10.2374 167.908 10.439 167.908 10.681C167.908 10.857 167.941 11.0147 168.007 11.154C168.073 11.286 168.19 11.407 168.359 11.517C168.535 11.627 168.784 11.7334 169.107 11.836L169.866 12.078C170.526 12.276 170.995 12.5327 171.274 12.848C171.553 13.156 171.692 13.585 171.692 14.135C171.692 14.5604 171.589 14.9344 171.384 15.257C171.179 15.5797 170.878 15.8327 170.482 16.016C170.093 16.1994 169.609 16.291 169.03 16.291C168.627 16.291 168.212 16.247 167.787 16.159C167.362 16.071 166.9 15.9427 166.401 15.774L166.665 14.718C167.156 14.894 167.6 15.0297 167.996 15.125C168.399 15.213 168.751 15.257 169.052 15.257Z',
      'M175.809 15.257C176.3 15.257 176.652 15.1654 176.865 14.982C177.085 14.7987 177.195 14.5457 177.195 14.223C177.195 14.047 177.162 13.8967 177.096 13.772C177.03 13.6474 176.909 13.5337 176.733 13.431C176.564 13.321 176.315 13.2147 175.985 13.112L175.248 12.881C174.603 12.6757 174.137 12.4044 173.851 12.067C173.565 11.7297 173.422 11.3007 173.422 10.78C173.422 10.428 173.517 10.1017 173.708 9.80105C173.899 9.50038 174.185 9.25838 174.566 9.07505C174.947 8.89172 175.42 8.80005 175.985 8.80005C176.388 8.80005 176.755 8.82938 177.085 8.88805C177.422 8.93938 177.796 9.01638 178.207 9.11905L178.031 10.175C177.591 10.0504 177.199 9.96238 176.854 9.91105C176.517 9.85238 176.22 9.82305 175.963 9.82305C175.494 9.82305 175.16 9.90738 174.962 10.076C174.764 10.2374 174.665 10.439 174.665 10.681C174.665 10.857 174.698 11.0147 174.764 11.154C174.83 11.286 174.947 11.407 175.116 11.517C175.292 11.627 175.541 11.7334 175.864 11.836L176.623 12.078C177.283 12.276 177.752 12.5327 178.031 12.848C178.31 13.156 178.449 13.585 178.449 14.135C178.449 14.5604 178.346 14.9344 178.141 15.257C177.936 15.5797 177.635 15.8327 177.239 16.016C176.85 16.1994 176.366 16.291 175.787 16.291C175.384 16.291 174.969 16.247 174.544 16.159C174.119 16.071 173.657 15.9427 173.158 15.774L173.422 14.718C173.913 14.894 174.357 15.0297 174.753 15.125C175.156 15.213 175.508 15.257 175.809 15.257Z',
    ];

    /**
     * The suffix in its shipped form: the HARNESS badge at the proportions the
     * original wordmark draws it (a 52×14 badge on a 24-unit cap height).
     * @returns the badge element.
     */
    function SuffixBadge() {
      return h('svg', {
        viewBox: '129.348 5.5 52 14',
        'aria-hidden': true,
        focusable: false,
        style: { display: 'block', flex: 'none', height: '0.95em', width: '3.53em' },
      },
      h('rect', { x: 129.348, y: 5.5, width: 52, height: 14, rx: 2, fill: 'currentColor' }),
      h('g', { clipPath: 'url(#dshbc-badge-clip)' },
        SUFFIX_BADGE_PATHS.map((d, index) =>
          h('path', { key: index, d, fill: 'var(--dsw-alias-label-primary-inverted)' }))),
      h('defs', null,
        h('clipPath', { id: 'dshbc-badge-clip' },
          h('rect', { width: 46, height: 14, fill: 'white', transform: 'translate(132.348 5.5)' }))));
    }

    /**
     * The suffix after the brand word, in the style the draft asks for.
     * @param values - the effective brand values.
     * @returns the suffix element, or null when it is hidden.
     */
    function suffixNode(values) {
      const style = SUFFIX_STYLES.includes(values.suffixStyle) ? values.suffixStyle : 'original';
      if (style === 'none') return null;
      if (style === 'original') return h(SuffixBadge, null);
      const text = values.suffixText || 'HARNESS';
      if (style === 'text') {
        return h('span', { style: { letterSpacing: '0.04em', whiteSpace: 'nowrap' } }, text);
      }
      return h('span', {
        style: {
          // Mirrors the shipped badge: the block takes the word's own colour
          // (which `currentColor` would make identical to the text), the
          // letters take the inverted one.
          background: 'var(--dsw-alias-label-primary)',
          borderRadius: '2px',
          color: 'var(--dsw-alias-label-primary-inverted)',
          fontSize: '0.62em',
          fontWeight: 600,
          letterSpacing: '0.06em',
          lineHeight: 1.5,
          padding: '0 0.35em',
          whiteSpace: 'nowrap',
        },
      }, text);
    }

    /**
     * The brand mark an image slot shows, or a neutral placeholder.
     * @param src - the data URL to show.
     * @param size - square edge in pixels.
     * @returns the mark element.
     */
    function markImage(src, size) {
      if (src) {
        return h('img', {
          src,
          alt: '',
          'aria-hidden': true,
          style: {
            display: 'block',
            height: `${size}px`,
            objectFit: 'contain',
            width: `${size}px`,
          },
        });
      }
      return h('svg', {
        viewBox: '0 0 36 36',
        width: size,
        height: size,
        'aria-hidden': true,
        style: { display: 'block', opacity: 0.45 },
      }, h('path', {
        d: 'M18 6 30 18 18 30 6 18Z',
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': 3,
      }));
    }

    /* ------------------------------------------------------------- the seats */

    /**
     * Sidebar brand mark seat: the configured logo at the shell's size.
     * @param props - host-supplied geometry.
     * @returns the mark.
     */
    function SidebarMark({ size }) {
      const { effective } = useBrand();
      return markImage(effective.sidebarMark, size);
    }

    /**
     * CSS that swaps the blank-home headline text for one the user typed.
     *
     * The headline is ui-conversation's own copy with no slot around it, so it
     * is reached structurally: the hero row is the div whose first child is the
     * span holding this plugin's mark, its second child is the shipped title
     * group, and that group's first child is the headline text. The original
     * text is dropped (its box goes with it) and the group's own `::before`
     * carries the new words in the group's inherited font, size and colour,
     * with the shipped badge following it exactly as before.
     * @param text - the headline to show.
     * @returns the stylesheet text.
     */
    function headlineCss(text) {
      const value = String(text)
        .replace(/[\r\n\t]/g, ' ')
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"');
      const scope = 'div:has(> span:first-child .dshbc-hero-mark) > span:nth-child(2)';
      return `${scope}::before { content: "${value}"; white-space: nowrap; }\n`
        + `${scope} > span:first-child { display: none; }`;
    }

    /**
     * Blank-home hero mark seat: the configured logo at the shell's size, plus
     * the headline stylesheet while a custom headline is configured.
     * @param props - host-supplied geometry.
     * @returns the mark.
     */
    function HeroMark({ size }) {
      const { effective } = useBrand();
      const headline = typeof effective.heroHeadline === 'string' ? effective.heroHeadline : '';
      return h('span', {
        className: 'dshbc-hero-mark',
        style: { display: 'inline-flex', alignItems: 'center' },
      },
      markImage(effective.heroMark, size),
      headline ? h('style', null, headlineCss(headline)) : null);
    }

    /**
     * The blank-home scroll-body layer that carried the click-triggered whale
     * animation: this plugin reuses the shipped layer id at a lower priority,
     * so the shipped layer is shadowed and only this pass-through renders.
     * @param props - layer props, including the wrapped conversation body.
     * @returns the untouched body.
     */
    function HeroFramePassthrough({ children }) {
      return children;
    }

    /**
     * Sidebar brand name seat: the configured wordmark with its own type.
     * @returns the wordmark text.
     */
    function BrandName() {
      const { effective } = useBrand();
      // Letters only: the word inherits the shell's font, size, weight and
      // colour, so changing it changes nothing but the characters.
      return h('span', {
        style: {
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.3em',
          maxWidth: '100%',
          minWidth: 0,
        },
      },
      h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
        effective.sidebarName),
      suffixNode(effective));
    }

    /* --------------------------------------------------------------- editor */

    /**
     * The bundle's configuration page: fields, live mock previews, and the
     * preview / apply / cancel controls.
     * @param props - host-supplied view and this package's translate seat.
     * @returns the editor.
     */
    function BrandEditor({ t }) {
      const state = useBrand();
      const { draft, committed } = state;

      // The tab shows whatever the interface shows: a preview, then the saved
      // values, then the captured baseline once nothing is configured.
      useEffect(() => {
        syncTab(state.effective);
      }, [state.effective]);

      /**
       * Read a chosen file into one draft field.
       * @param field - the configuration field to fill.
       * @param reader - how to turn the file into a storable value.
       * @returns the change handler for the file input.
       */
      const picker = (field, reader = readImage) => (event) => {
        const file = event.target.files && event.target.files[0];
        event.target.value = '';
        if (!file) return;
        update({ error: null });
        reader(file)
          .then((dataUrl) => {
            // A read landing while a save is in flight would be reported as
            // saved without having been written; ask for the file again.
            if (model.saving) {
              update({ error: 'imageDropped' });
              return;
            }
            setField(field, dataUrl);
          })
          .catch((error) => update({ error: error && error.brandKey ? error.brandKey : 'imageReadFailed' }));
      };

      const busy = state.saving;
      const ready = state.status === 'ready';
      const suffixStyle = SUFFIX_STYLES.includes(draft.suffixStyle) ? draft.suffixStyle : 'original';
      const shellBytes = draft.shellProduct ? new TextEncoder().encode(draft.shellProduct).length : 0;
      const shellTooLong = shellBytes > SHELL_PRODUCT_MAX_BYTES;
      const blank = FIELDS.every((field) => committed[field] === EMPTY[field]);

      const statusText = state.status === 'loading'
        ? t('status.loading')
        : state.status === 'unavailable'
          ? t('status.unavailable')
          : state.preview
            ? t('status.previewing')
            : blank
              ? t('status.unconfigured')
              : t('status.saved');
      const statusColour = state.status !== 'ready'
        ? 'var(--dsw-alias-label-secondary)'
        : state.preview
          ? 'var(--dsw-alias-state-warn-primary)'
          : blank
            ? 'var(--dsw-alias-label-secondary)'
            : 'var(--dsw-alias-state-success-primary)';

      const errorText = state.error ? t(`error.${state.error}`) : null;

      return h('section', {
        style: { display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: '760px' },
        'aria-label': t('section.editor'),
      },
      h('style', null, STYLE_CSS),
      h('div', { style: { ...ROW_STYLE, justifyContent: 'space-between' } },
        h('span', {
          role: 'status',
          'aria-live': 'polite',
          style: { color: statusColour, fontSize: '12px', fontWeight: 600 },
        }, statusText),
        state.status === 'ready' && !state.writable
          ? h('span', { style: { color: 'var(--dsw-alias-state-warn-primary)', fontSize: '12px' } }, t('status.readOnly'))
          : null),
      errorText
        ? h('div', {
          role: 'alert',
          style: {
            background: 'var(--dsw-alias-bg-layer-2)',
            border: '1px solid var(--dsw-alias-state-error-primary)',
            borderRadius: '6px',
            color: 'var(--dsw-alias-state-error-primary)',
            fontSize: '12px',
            padding: '8px 10px',
          },
        }, errorText)
        : null,

      /* ---- sidebar ---- */
      h('section', { style: SECTION_STYLE },
        h('strong', { style: { color: 'var(--dsw-alias-label-primary)', fontSize: '13px' } }, t('section.sidebar')),
        h('div', { style: ROW_STYLE },
          h('div', { style: { ...FIELD_STYLE, alignItems: 'center', display: 'flex', gap: '10px', width: 'auto' } },
            markImage(draft.sidebarMark, 28),
            h('span', {
              style: {
                // The mock inherits its own container's type, like the live
                // seat inherits the shell's, so neither hardcodes a size.
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3em',
                maxWidth: '240px',
                minWidth: 0,
              },
            },
            h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
              draft.sidebarName || t('mock.defaultName')),
            suffixNode(draft))),
          h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '11px' } }, t('mock.sidebar'))),
        h('div', { style: LABEL_STYLE },
          h('span', null, t('field.logo')),
          h('div', { style: ROW_STYLE },
            h('label', { className: 'dshbc-file', style: controlStyle({ ...BUTTON_STYLE, cursor: 'pointer' }, busy) },
              t('action.choose'),
              h('input', {
                type: 'file',
                accept: 'image/png,image/webp,image/jpeg,image/svg+xml',
                onChange: picker('sidebarMark'),
                disabled: busy,
                style: { position: 'absolute', left: 0, top: 0, width: '1px', height: '1px', opacity: 0, overflow: 'hidden', margin: 0 },
              })),
            draft.sidebarMark
              ? h('button', { type: 'button', className: 'dshbc-focus', style: controlStyle(BUTTON_STYLE, busy), disabled: busy, onClick: () => setField('sidebarMark', '') }, t('action.clear'))
              : null)),
        h('label', { style: LABEL_STYLE },
          t('field.brandName'),
          h('input', {
            type: 'text',
            className: 'dshbc-focus',
            value: draft.sidebarName,
            maxLength: 64,
            disabled: busy,
            placeholder: t('placeholder.brandName'),
            onChange: (event) => setField('sidebarName', event.target.value),
            style: FIELD_STYLE,
          })),
        h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '11px' } }, t('hint.brandName')),
        h('div', { style: ROW_STYLE },
          h('label', { style: { ...LABEL_STYLE, flex: '1 1 300px' } },
            t('field.suffixStyle'),
            h('select', {
              className: 'dshbc-focus',
              value: suffixStyle,
              disabled: busy || draft.sidebarName === '',
              onChange: (event) => setField('suffixStyle', event.target.value),
              style: FIELD_STYLE,
            },
            SUFFIX_STYLES.map((style) => h('option', { key: style, value: style }, t(`suffix.${style}`))))),
          h('label', { style: { ...LABEL_STYLE, flex: '1 1 160px' } },
            t('field.suffixText'),
            h('input', {
              type: 'text',
              className: 'dshbc-focus',
              value: draft.suffixText,
              maxLength: 16,
              disabled: busy || draft.sidebarName === '' || suffixStyle === 'original' || suffixStyle === 'none',
              placeholder: 'HARNESS',
              onChange: (event) => setField('suffixText', event.target.value),
              style: FIELD_STYLE,
            })))),

      /* ---- hero ---- */
      h('section', { style: SECTION_STYLE },
        h('strong', { style: { color: 'var(--dsw-alias-label-primary)', fontSize: '13px' } }, t('section.hero')),
        h('div', {
          style: {
            alignItems: 'center',
            background: 'var(--dsw-alias-bg-base)',
            border: '1px solid var(--dsw-alias-border-l1)',
            borderRadius: '8px',
            color: 'var(--dsw-alias-label-secondary)',
            display: 'flex',
            flexDirection: 'column',
            fontSize: '11px',
            gap: '8px',
            padding: '18px 12px',
          },
        },
        markImage(draft.heroMark, 44),
        h('span', { style: { color: 'var(--dsw-alias-label-primary)', fontSize: '14px' } },
          draft.heroHeadline || t('mock.headline')),
        h('span', null, t('mock.hero'))),
        h('div', { style: ROW_STYLE },
          h('label', { className: 'dshbc-file', style: controlStyle({ ...BUTTON_STYLE, cursor: 'pointer' }, busy) },
            t('action.choose'),
            h('input', {
              type: 'file',
              accept: 'image/png,image/webp,image/jpeg,image/svg+xml',
              onChange: picker('heroMark'),
              disabled: busy,
              style: { position: 'absolute', left: 0, top: 0, width: '1px', height: '1px', opacity: 0, overflow: 'hidden', margin: 0 },
            })),
          draft.sidebarMark
            ? h('button', {
              type: 'button',
              className: 'dshbc-focus',
              style: controlStyle(BUTTON_STYLE, busy || draft.heroMark === draft.sidebarMark),
              disabled: busy || draft.heroMark === draft.sidebarMark,
              onClick: () => setField('heroMark', draft.sidebarMark),
            }, t('action.useSidebarLogo'))
            : null,
          draft.heroMark
            ? h('button', { type: 'button', className: 'dshbc-focus', style: controlStyle(BUTTON_STYLE, busy), disabled: busy, onClick: () => setField('heroMark', '') }, t('action.clear'))
            : null),
        h('label', { style: LABEL_STYLE },
          t('field.headline'),
          h('input', {
            type: 'text',
            className: 'dshbc-focus',
            value: draft.heroHeadline,
            maxLength: 48,
            disabled: busy,
            placeholder: t('placeholder.headline'),
            onChange: (event) => setField('heroHeadline', event.target.value),
            style: FIELD_STYLE,
          })),
        h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '11px', lineHeight: 1.6 } }, t('hint.headline'))),

      /* ---- tab ---- */
      h('section', { style: SECTION_STYLE },
        h('strong', { style: { color: 'var(--dsw-alias-label-primary)', fontSize: '13px' } }, t('section.tab')),
        h('div', { style: { display: 'flex', alignItems: 'flex-end' } },
          h('div', {
            style: {
              alignItems: 'center',
              background: 'var(--dsw-alias-bg-layer-2)',
              border: '1px solid var(--dsw-alias-border-l1)',
              borderBottom: 'none',
              borderRadius: '8px 8px 0 0',
              display: 'flex',
              gap: '6px',
              maxWidth: '260px',
              padding: '5px 10px',
            },
          },
          markImage(draft.favicon, 14),
          h('span', {
            style: {
              color: 'var(--dsw-alias-label-primary)',
              fontSize: '12px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            },
          }, draft.title || document.title)),
          h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '11px', marginLeft: '8px' } }, t('mock.tab'))),
        h('label', { style: LABEL_STYLE },
          t('field.title'),
          h('input', {
            type: 'text',
            className: 'dshbc-focus',
            value: draft.title,
            maxLength: 200,
            disabled: busy,
            placeholder: t('placeholder.title'),
            onChange: (event) => setField('title', event.target.value),
            style: FIELD_STYLE,
          })),
        h('label', { style: { ...LABEL_STYLE, flexDirection: 'row', alignItems: 'center', gap: '6px' } },
          h('input', {
            type: 'checkbox',
            className: 'dshbc-focus',
            checked: draft.syncTitle === true,
            disabled: busy,
            onChange: (event) => setField('syncTitle', event.target.checked),
          }),
          t('field.syncTitle')),
        h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '11px', lineHeight: 1.6 } }, t('hint.syncTitle')),
        h('div', { style: ROW_STYLE },
          h('label', { className: 'dshbc-file', style: controlStyle({ ...BUTTON_STYLE, cursor: 'pointer' }, busy) },
            t('action.choose'),
            h('input', {
              type: 'file',
              accept: 'image/png,image/webp,image/jpeg,image/svg+xml',
              onChange: picker('favicon'),
              disabled: busy,
              style: { position: 'absolute', left: 0, top: 0, width: '1px', height: '1px', opacity: 0, overflow: 'hidden', margin: 0 },
            })),
          draft.sidebarMark
            ? h('button', {
              type: 'button',
              className: 'dshbc-focus',
              style: controlStyle(BUTTON_STYLE, busy || draft.favicon === draft.sidebarMark),
              disabled: busy || draft.favicon === draft.sidebarMark,
              onClick: () => setField('favicon', draft.sidebarMark),
            }, t('action.useSidebarLogo'))
            : null,
          draft.favicon
            ? h('button', { type: 'button', className: 'dshbc-focus', style: controlStyle(BUTTON_STYLE, busy), disabled: busy, onClick: () => setField('favicon', '') }, t('action.clear'))
            : null),
        h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '11px' } }, t('hint.image'))),

      /* ---- desktop ---- */
      h('section', { style: SECTION_STYLE },
        h('strong', { style: { color: 'var(--dsw-alias-label-primary)', fontSize: '13px' } }, t('section.desktop')),
        h('div', { style: ROW_STYLE },
          h('span', {
            style: {
              color: committed.desktopIcon
                ? 'var(--dsw-alias-state-success-primary)'
                : 'var(--dsw-alias-label-secondary)',
              fontSize: '12px',
            },
          }, committed.desktopIcon ? t('desktop.configured') : t('desktop.none')),
          draft.desktopIcon !== committed.desktopIcon
            ? h('span', { style: { color: 'var(--dsw-alias-state-warn-primary)', fontSize: '12px' } }, t('status.previewing'))
            : null),
        h('div', { style: LABEL_STYLE },
          h('span', null, t('field.desktopIcon')),
          h('div', { style: ROW_STYLE },
          draft.desktopIcon
            ? h('img', {
              src: draft.desktopIcon,
              alt: '',
              'aria-hidden': true,
              style: {
                background: 'var(--dsw-alias-bg-base)',
                border: '1px solid var(--dsw-alias-border-l1)',
                borderRadius: '6px',
                height: '48px',
                objectFit: 'contain',
                padding: '4px',
                width: '48px',
              },
            })
            : h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '11px' } }, t('desktop.none')),
          h('label', { className: 'dshbc-file', style: controlStyle({ ...BUTTON_STYLE, cursor: 'pointer' }, busy) },
            t('action.choose'),
            h('input', {
              type: 'file',
              accept: '.ico,image/x-icon,image/png,image/webp,image/jpeg',
              onChange: picker('desktopIcon', readDesktopIcon),
              disabled: busy,
              style: { position: 'absolute', left: 0, top: 0, width: '1px', height: '1px', opacity: 0, overflow: 'hidden', margin: 0 },
            })),
          draft.desktopIcon
            ? h('button', {
              type: 'button',
              className: 'dshbc-focus',
              style: controlStyle(BUTTON_STYLE, busy),
              disabled: busy,
              onClick: () => setField('desktopIcon', ''),
            }, t('action.clear'))
            : null)),
        h('label', { style: LABEL_STYLE },
          t('field.shortcutName'),
          h('input', {
            type: 'text',
            className: 'dshbc-focus',
            value: draft.shortcutName,
            maxLength: 80,
            // The host only renames shortcuts when a desktop icon is configured,
            // so the name field has no effect until one is.
            disabled: busy || !draft.desktopIcon,
            placeholder: t(draft.desktopIcon ? 'placeholder.shortcutName' : 'placeholder.shortcutNameNoIcon'),
            onChange: (event) => setField('shortcutName', event.target.value),
            style: FIELD_STYLE,
          })),
        h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '11px', lineHeight: 1.6 } }, t('hint.desktop'))),

      /* ---- shell text ---- */
      h('section', { style: SECTION_STYLE },
        h('strong', { style: { color: 'var(--dsw-alias-label-primary)', fontSize: '13px' } }, t('section.shell')),
        h('label', { style: LABEL_STYLE },
          t('field.shellProduct'),
          h('input', {
            type: 'text',
            className: 'dshbc-focus',
            value: draft.shellProduct,
            maxLength: 40,
            disabled: busy,
            placeholder: t('placeholder.shellProduct'),
            onChange: (event) => setField('shellProduct', event.target.value),
            style: FIELD_STYLE,
          })),
        shellTooLong
          ? h('span', {
            role: 'alert',
            style: { color: 'var(--dsw-alias-state-error-primary)', fontSize: '11px' },
          }, t('error.shellProductTooLong', { max: SHELL_PRODUCT_MAX_BYTES, bytes: shellBytes }))
          : null,
        h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '11px', lineHeight: 1.6 } }, t('hint.shellProduct'))),

      /* ---- actions ---- */
      h('div', { style: ROW_STYLE },
        h('button', {
          type: 'button',
          className: 'dshbc-focus',
          style: controlStyle(BUTTON_STYLE, !ready || busy || !state.dirty),
          disabled: !ready || busy || !state.dirty,
          onClick: startPreview,
        }, t('action.preview')),
        h('button', {
          type: 'button',
          className: 'dshbc-focus',
          style: controlStyle(PRIMARY_STYLE, !ready || busy || !state.writable || !state.dirty || shellTooLong),
          disabled: !ready || busy || !state.writable || !state.dirty || shellTooLong,
          onClick: confirm,
        }, state.saving ? t('action.saving') : t('action.apply')),
        h('button', {
          type: 'button',
          className: 'dshbc-focus',
          style: controlStyle(BUTTON_STYLE, busy || (!state.preview && !state.dirty)),
          disabled: busy || (!state.preview && !state.dirty),
          onClick: cancelPreview,
        }, t('action.cancel')),
        h('button', {
          type: 'button',
          className: 'dshbc-focus',
          style: controlStyle(DANGER_STYLE, !ready || busy || !state.writable || (blank && !state.preview)),
          disabled: !ready || busy || !state.writable || (blank && !state.preview),
          onClick: resetToDefault,
        }, t('action.reset'))),
      h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '11px', lineHeight: 1.6 } }, t('hint.flow')));
    }

    /* ------------------------------------------------------------- lifecycle */

    /**
     * Take one brand seat while a value is configured for it, and release it
     * when the value clears so the shipped artwork returns.
     * @param ctx - client context owning the slot registry.
     * @param slot - the slot key to occupy.
     * @param needed - whether the current view needs the seat.
     * @param component - the seat's component.
     */
    function seat(ctx, slot, needed, component) {
      ctx.slots.inject(slot, () => {
        let off = null;
        const sync = () => {
          const want = needed(view.effective);
          if (want && off === null) off = ctx.slots.register({ name: slot, priority: PRIORITY }, component);
          else if (!want && off !== null) {
            off();
            off = null;
          }
        };
        sync();
        const unsubscribe = subscribe(sync);
        return () => {
          unsubscribe();
          if (off !== null) {
            off();
            off = null;
          }
        };
      });
    }

    return {
      inject: ['slots', 'locale', 'configForms'],
      /**
       * Publish the copy, bind the configuration form, and take the seats.
       * @param ctx - client context.
       */
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }));

        form = ctx.configForms.get(ENTRY);
        const sync = () => syncForm(form);
        sync();
        // The form, never this module store: syncForm writes the store, so a
        // store subscription here would re-enter itself on every update.
        ctx.effect(() => form.subscribe(sync));
        // The shell rewrites the document title itself; keep it in our words.
        ctx.effect(() => installTitleSync());

        seat(ctx, 'sidebar.brand.mark', (value) => Boolean(value.sidebarMark), SidebarMark);
        seat(ctx, 'sidebar.brand.name', (value) => Boolean(value.sidebarName), BrandName);
        // The hero seat carries the logo, and also anchors the headline
        // stylesheet while only a headline is configured.
        seat(ctx, 'conversation.hero.brand.mark',
          (value) => Boolean(value.heroMark || value.heroHeadline), HeroMark);
        // The shipped click-triggered whale lives in this layer; reusing its id
        // at a lower priority shadows it, so the animation never mounts.
        ctx.slots.inject('conversation.hero.frame', () => ctx.slots.register({
          name: 'conversation.hero.frame',
          id: 'pixel-whale',
          priority: -100,
        }, HeroFramePassthrough));

        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config',
          key: PACKAGE,
          locale: NS,
        }, BrandEditor));
      },
    };
  },
});

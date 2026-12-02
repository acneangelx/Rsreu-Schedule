import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT_PATH = path.join(__dirname, "RSREU_Schedule_4724.js");

function createScriptableMocks(options = {}) {
  const virtualFs = new Map(options.initialFiles || []);
  const state = {
    lastWidget: null,
    lastPresentedWidget: null,
    presentedMedium: false,
    completedCount: 0,
    fetchedUrls: [],
    notifications: [],
    webViews: [],
    safariOpenedUrls: [],
  };

  class MockColor {
    constructor(hex, alpha = 1) {
      this.hex = hex;
      this.alpha = alpha;
    }
    static dynamic(light, dark) {
      return { type: "dynamic", light, dark };
    }
    static white() {
      return new MockColor("#FFFFFF");
    }
  }

  class MockFont {
    constructor(weight, size) {
      this.weight = weight;
      this.size = size;
    }
    static systemFont(s) {
      return new MockFont("regular", s);
    }
    static mediumSystemFont(s) {
      return new MockFont("medium", s);
    }
    static semiboldSystemFont(s) {
      return new MockFont("semibold", s);
    }
    static boldSystemFont(s) {
      return new MockFont("bold", s);
    }
  }

  class MockSize {
    constructor(width, height) {
      this.width = width;
      this.height = height;
    }
  }

  class MockData {
    constructor(buf) {
      this.buffer = buf;
    }
    static fromBase64String(b64) {
      return new MockData(Buffer.from(b64, "base64"));
    }
  }

  class MockImage {
    constructor(data) {
      this.data = data;
    }
    static fromData(data) {
      if (!data || !data.buffer || data.buffer.length === 0) return null;
      return new MockImage(data);
    }
  }

  class MockWidgetNode {
    constructor(kind, extra = {}) {
      this.kind = kind;
      this.children = [];
      Object.assign(this, extra);
    }
    addStack() {
      const stack = new MockWidgetNode("stack", { layout: "horizontal" });
      this.children.push(stack);
      return stack;
    }
    addText(text) {
      const node = new MockWidgetNode("text", { text: String(text) });
      this.children.push(node);
      return node;
    }
    addImage(img) {
      const node = new MockWidgetNode("image", {
        image: img,
        imageSize: null,
        cornerRadius: 0,
        contentMode: null,
        applyFittingContentMode() {
          this.contentMode = "fit";
        },
        applyFillingContentMode() {
          this.contentMode = "fill";
        },
      });
      this.children.push(node);
      return node;
    }
    addSpacer(length = null) {
      const node = new MockWidgetNode("spacer", { length });
      this.children.push(node);
      return node;
    }
    layoutHorizontally() {
      this.layout = "horizontal";
    }
    layoutVertically() {
      this.layout = "vertical";
    }
    centerAlignContent() {}
    topAlignContent() {}
    setPadding(t, l, b, r) {
      this.padding = [t, l, b, r];
    }
  }

  class MockListWidget extends MockWidgetNode {
    constructor() {
      super("widget");
      this.url = null;
      this.refreshAfterDate = null;
      this.backgroundColor = null;
      this.backgroundImage = null;
    }
    async presentMedium() {
      state.presentedMedium = true;
      state.lastPresentedWidget = this;
    }
  }

  function makeFileManager(root) {
    return {
      cacheDirectory: () => `${root}/cache`,
      documentsDirectory: () => `${root}/docs`,
      joinPath: (a, b) => `${a}/${b}`,
      fileExists: (p) => virtualFs.has(p),
      readString: (p) => virtualFs.get(p),
      writeString: (p, str) => virtualFs.set(p, String(str)),
      readImage: (p) => virtualFs.get(p),
    };
  }

  class MockRequest {
    constructor(url) {
      this.url = url;
      this.timeoutInterval = 10;
    }
    async loadString() {
      state.fetchedUrls.push(this.url);
      if (options.networkHandler) {
        return await options.networkHandler(this.url);
      }
      const res = await fetch(this.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    }
  }

  class MockAlert {
    constructor() {
      this.actions = [];
      this.cancelAction = null;
    }
    addAction(title) {
      this.actions.push(title);
    }
    addCancelAction(title) {
      this.cancelAction = title;
    }
    async presentSheet() {
      return options.alertChoice !== undefined ? options.alertChoice : 0;
    }
  }

  class MockNotification {
    constructor() {
      this.title = "";
      this.body = "";
      this.sound = null;
      this.openURL = null;
    }
    async schedule() {
      state.notifications.push({
        title: this.title,
        body: this.body,
        sound: this.sound,
        openURL: this.openURL,
      });
    }
  }

  class MockWebView {
    constructor() {
      this.loadedHtml = null;
      this.presented = false;
      this.fullscreen = null;
      this.shouldAllowRequest = null;
      state.webViews.push(this);
    }
    async loadHTML(html) {
      this.loadedHtml = html;
    }
    async present(fullscreen = false) {
      this.presented = true;
      this.fullscreen = fullscreen;
    }
  }

  const MockSafari = {
    open(url) {
      state.safariOpenedUrls.push(url);
    },
  };

  const RealDate = Date;
  let FixedDate = RealDate;
  if (options.fixedNow) {
    const fixedMs = options.fixedNow.getTime();
    FixedDate = class extends RealDate {
      constructor(...args) {
        if (args.length === 0) {
          super(fixedMs);
        } else {
          super(...args);
        }
      }
      static now() {
        return fixedMs;
      }
    };
  }

  const contextObj = {
    console,
    Date: FixedDate,
    ListWidget: MockListWidget,
    Color: MockColor,
    Font: MockFont,
    Size: MockSize,
    Data: MockData,
    Image: MockImage,
    FileManager: {
      local: () => makeFileManager("/local"),
      iCloud: () => makeFileManager("/icloud"),
    },
    Request: MockRequest,
    Alert: MockAlert,
    Notification: MockNotification,
    WebView: MockWebView,
    Safari: MockSafari,
    args: options.args || { queryParameters: {} },
    Script: {
      name: () => options.scriptName || "RSREU_Schedule_4724",
      setWidget(w) {
        state.lastWidget = w;
      },
      complete() {
        state.completedCount += 1;
      },
    },
    config: {
      runsInWidget: options.runsInWidget !== undefined ? options.runsInWidget : true,
    },
    __SCRIPTABLE_TEST_MODE__: true,
  };
  contextObj.globalThis = contextObj;

  const code = fs.readFileSync(SCRIPT_PATH, "utf8");
  const ctx = vm.createContext(contextObj);
  vm.runInContext(code, ctx, { filename: "RSREU_Schedule_4724.js" });

  return {
    exports: ctx.__TEST_EXPORTS__,
    state,
    virtualFs,
  };
}

function collectNodes(node, predicate, out = []) {
  if (!node) return out;
  if (predicate(node)) out.push(node);
  if (Array.isArray(node.children)) {
    for (const ch of node.children) collectNodes(ch, predicate, out);
  }
  return out;
}

function collectTexts(widget) {
  return collectNodes(widget, (n) => n.kind === "text").map((n) => n.text);
}

function collectImages(widget) {
  return collectNodes(widget, (n) => n.kind === "image");
}

function getLessonRows(widget) {
  // Top-level children of workday widget: header stack, spacer, [row stack, spacer, ...]
  return widget.children.filter(
    (n, idx) => idx > 0 && n.kind === "stack" && n.layout === "horizontal"
  );
}

async function runTests() {
  const sourceCode = fs.readFileSync(SCRIPT_PATH, "utf8");

  // 0. Проверка чистоты файла (нет Node API)
  assert.equal(/\brequire\s*\(/.test(sourceCode), false, "No require() allowed");
  assert.equal(/\bmodule\.exports\b/.test(sourceCode), false, "No module.exports allowed");
  console.log("[PASS] 0. Static check: clean Scriptable JS without Node-only APIs");

  // 1. Проверка встроенной JPEG-картинки
  const baseEnv = createScriptableMocks();
  const { exports: exp } = baseEnv;
  const imgBuf = Buffer.from(exp.DAY_OFF_IMAGE_BASE64, "base64");
  assert.ok(imgBuf.length > 5000 && imgBuf.length < 50 * 1024, `JPEG size ${imgBuf.length}`);
  assert.equal(imgBuf[0], 0xff);
  assert.equal(imgBuf[1], 0xd8);
  assert.equal(imgBuf[2], 0xff);
  const loadedImg = exp.loadDayOffImage();
  assert.ok(loadedImg !== null, "loadDayOffImage should decode embedded JPEG");
  console.log(`[PASS] 1. Embedded bunny JPEG valid (${imgBuf.length} bytes, FF D8 FF)`);

  // 2. Проверка локальных дат после 00:00 и форматирования оставшегося времени
  const monEarly = new Date(2026, 10, 30, 0, 5, 0);
  const thuEarly = new Date(2026, 11, 3, 0, 5, 0);
  const sunLate = new Date(2026, 11, 6, 23, 55, 0);
  assert.equal(exp.formatISO(monEarly), "2026-11-30");
  assert.equal(exp.getMondayISO(monEarly), "2026-11-30");
  assert.equal(exp.formatISO(thuEarly), "2026-12-03");
  assert.equal(exp.getMondayISO(thuEarly), "2026-11-30");
  assert.equal(exp.formatISO(sunLate), "2026-12-06");
  assert.equal(exp.getMondayISO(sunLate), "2026-11-30");
  assert.equal(exp.formatRemainingTime(35), "ещё 35 мин");
  assert.equal(exp.formatRemainingTime(60), "ещё 1 ч");
  assert.equal(exp.formatRemainingTime(75), "ещё 1ч 15м");

  const nextRefresh = exp.computeRefreshDate(thuEarly, []);
  const expectedMidnight = new Date(2026, 11, 4, 0, 1, 0).getTime();
  assert.ok(
    nextRefresh.getTime() > thuEarly.getTime() && nextRefresh.getTime() <= expectedMidnight,
    "Refresh timestamp stays in valid future window before next midnight"
  );
  const lateRefresh = exp.computeRefreshDate(new Date(2026, 11, 3, 23, 58, 0), []);
  assert.equal(
    lateRefresh.getTime(),
    expectedMidnight,
    "Refresh at 23:58 caps cleanly at 00:01 next day"
  );
  console.log("[PASS] 2. Local date, midnight rollover & remaining-time helpers verified");

  // 3. Живой fetch + парсинг двух реальных недель (2026-11-30 знам. и 2026-11-23 числ.)
  const htmlZnamRes = await fetch(
    "https://rasp.rsreu.ru/schedule-frame/group?faculty=5&group=103&date=2026-11-30"
  );
  assert.equal(htmlZnamRes.ok, true);
  const htmlZnam = await htmlZnamRes.text();
  const weekZnam = exp.parseScheduleHtml(htmlZnam, "2026-11-30");

  assert.equal(weekZnam.hasTable, true);
  assert.equal(weekZnam.mondayISO, "2026-11-30");
  assert.equal(weekZnam.weekType, "знам.");

  const monLessons = weekZnam.days["2026-11-30"];
  assert.equal(monLessons.length, 4);
  assert.equal(monLessons[0].subject, "Бизнес-анализ");
  assert.equal(monLessons[0].lecturerDisplay, "Громов А.Ю.");
  assert.equal(monLessons[0].classroomDisplay, "465 C");
  assert.equal(monLessons[1].subject, "Деловые коммуникации");
  assert.equal(monLessons[1].classroomDisplay, "110 L");
  assert.equal(monLessons[3].subject, "Технологии разработки ИС");

  const tueLessons = weekZnam.days["2026-12-01"];
  assert.equal(tueLessons.length, 3);
  assert.equal(tueLessons[0].subject, "Производ. / технол. практика");
  assert.equal(tueLessons[1].subject, "Операционные системы");
  assert.equal(tueLessons[1].typeShort, "Лаб");
  assert.equal(tueLessons[1].lecturerDisplay, "Дербуков / Бастрычкин");
  assert.equal(tueLessons[1].classroomDisplay, "210 C");

  assert.equal(weekZnam.days["2026-12-02"].length, 0);

  const thuLessons = weekZnam.days["2026-12-03"];
  assert.equal(thuLessons.length, 4);
  assert.equal(thuLessons[0].subject, "Физкультура");
  assert.equal(thuLessons[0].lecturerDisplay, "");
  assert.equal(thuLessons[0].classroomDisplay, "Стадион РГРТУ C");
  assert.equal(thuLessons[1].subject, "Бизнес-планирование в ИТ");
  assert.equal(thuLessons[2].classroomDisplay, "267 C");
  assert.equal(thuLessons[3].subject, "ООП");

  const friLessons = weekZnam.days["2026-12-04"];
  assert.equal(friLessons.length, 4);
  assert.equal(friLessons[2].subject, "Выч. системы и сети");
  assert.equal(friLessons[3].subject, "ООП");
  assert.equal(friLessons[3].typeShort, "Лаб");
  assert.equal(friLessons[3].lecturerDisplay, "Андрусяк / Бастрычкин");
  assert.equal(friLessons[3].classroomDisplay, "02/1 B");

  const htmlChislRes = await fetch(
    "https://rasp.rsreu.ru/schedule-frame/group?faculty=5&group=103&date=2026-11-23"
  );
  assert.equal(htmlChislRes.ok, true);
  const htmlChisl = await htmlChislRes.text();
  const weekChisl = exp.parseScheduleHtml(htmlChisl, "2026-11-23");
  assert.equal(weekChisl.weekType, "числ.");
  assert.equal(weekChisl.days["2026-11-24"][2].subject, "Выч. системы и сети");
  assert.equal(weekChisl.days["2026-11-24"][2].lecturerDisplay, "Дудко / Аверин");
  assert.equal(weekChisl.days["2026-11-25"].length, 0);
  console.log("[PASS] 3. Live HTML fetch, parse & original building codes (C/L/B) verified");

  // 4a. E2E main(): Во время перерыва / до первой пары (Четверг 13:20 -> за 15 мин до физры)
  // НЕ должно быть ни подложки, ни "ещё"/"через"
  const beforeEnv = createScriptableMocks({
    runsInWidget: true,
    fixedNow: new Date(2026, 11, 3, 13, 20, 0),
  });
  await beforeEnv.exports.main();
  const wBefore = beforeEnv.state.lastWidget;
  assert.ok(wBefore, "Widget should be set");
  assert.equal(
    wBefore.url,
    "scriptable:///run?scriptName=RSREU_Schedule_4724&view=week"
  );
  assert.equal(beforeEnv.state.webViews.length, 0, "WebView must NEVER run in widget mode");
  const beforeTexts = collectTexts(wBefore);
  assert.ok(beforeTexts.includes("Четверг, 3 дек"));
  assert.ok(beforeTexts.includes("знам. · 4 пары"));
  assert.equal(
    beforeTexts.some((t) => t.includes("ещё") || t.includes("через")),
    false,
    `No countdown allowed before lesson: ${beforeTexts}`
  );
  for (const row of getLessonRows(wBefore)) {
    assert.equal(row.backgroundColor, undefined, "No tinted card before lesson starts");
  }
  console.log("[PASS] 4a. Before-lesson workday: zero tint & zero countdown verified");

  // 4b. E2E main(): Идёт 2-я пара (Четверг 16:20, 15:20–16:55 -> осталось 35 мин)
  const activeEnv = createScriptableMocks({
    runsInWidget: true,
    fixedNow: new Date(2026, 11, 3, 16, 20, 0),
  });
  await activeEnv.exports.main();
  const wActive = activeEnv.state.lastWidget;
  const activeRows = getLessonRows(wActive);
  assert.equal(activeRows.length, 4);
  assert.equal(activeRows[0].backgroundColor, undefined);
  assert.ok(activeRows[1].backgroundColor, "2nd row (current lesson) must have tinted card");
  assert.equal(activeRows[1].cornerRadius, 8);
  assert.equal(activeRows[2].backgroundColor, undefined);
  assert.equal(activeRows[3].backgroundColor, undefined);
  const row1Texts = collectTexts(activeRows[1]);
  assert.ok(row1Texts.includes("ещё 35 мин"), `Expected ещё 35 мин, got: ${row1Texts}`);
  assert.ok(
    wActive.refreshAfterDate.getTime() <= new Date(2026, 11, 3, 16, 30, 0).getTime(),
    "Refresh should schedule sooner (<=10 min) during active lesson"
  );
  console.log("[PASS] 4b. Active lesson card tint + 'ещё 35 мин' verified");

  // 4c. Четверг 15:40 (осталось 75 мин -> 'ещё 1ч 15м')
  const activeLongEnv = createScriptableMocks({
    runsInWidget: true,
    fixedNow: new Date(2026, 11, 3, 15, 40, 0),
  });
  await activeLongEnv.exports.main();
  const longRow1Texts = collectTexts(getLessonRows(activeLongEnv.state.lastWidget)[1]);
  assert.ok(longRow1Texts.includes("ещё 1ч 15м"), `Expected ещё 1ч 15м, got: ${longRow1Texts}`);
  console.log("[PASS] 4c. Active lesson >60 min format ('ещё 1ч 15м') verified");

  // 4d. Выходной среда (2026-12-02) -> Зайка + Дальше: Чт, 13:35
  const wedEnv = createScriptableMocks({
    runsInWidget: true,
    fixedNow: new Date(2026, 11, 2, 10, 0, 0),
  });
  await wedEnv.exports.main();
  const wWed = wedEnv.state.lastWidget;
  const wedTexts = collectTexts(wWed);
  const wedImgs = collectImages(wWed);
  assert.equal(wedImgs.length, 1);
  assert.equal(wedImgs[0].imageSize.width, 166);
  assert.equal(wedImgs[0].imageSize.height, 125);
  assert.ok(wedTexts.includes("Выходной"));
  assert.ok(wedTexts.some((t) => t.includes("Дальше: Чт, 13:35")));
  console.log("[PASS] 4d. Wednesday day-off rendered bunny (166x125) + next workday hint");

  // 4e. Выходные Сб/Вс (2026-12-05 / 2026-12-06) -> Зайка + подгрузка след. недели (Дальше: Пн, 11:40 (числ.))
  for (const [day, label] of [
    [new Date(2026, 11, 5, 11, 0, 0), "Saturday"],
    [new Date(2026, 11, 6, 11, 0, 0), "Sunday"],
  ]) {
    const weekendEnv = createScriptableMocks({
      runsInWidget: true,
      fixedNow: day,
    });
    await weekendEnv.exports.main();
    const wEnd = weekendEnv.state.lastWidget;
    const imgs = collectImages(wEnd);
    const texts = collectTexts(wEnd);
    assert.equal(imgs.length, 1, `${label} must render bunny image`);
    assert.ok(texts.includes("Выходной"), `${label} must show Выходной`);
    assert.ok(
      texts.some((t) => t.includes("Дальше: Пн, 11:40 (числ.)")),
      `${label} must show Monday next week hint, got: ${texts}`
    );
    assert.ok(
      weekendEnv.state.fetchedUrls.some((u) => u.includes("date=2026-12-07")),
      `${label} must fetch 2026-12-07`
    );
  }
  console.log("[PASS] 4e. Weekend Sat & Sun fetched 2026-12-07 and rendered 'Дальше: Пн, 11:40 (числ.)'");

  // 4f. Офлайн-кеш (тёплый кеш -> офлайн-расписание)
  const warmCacheEnv = createScriptableMocks({
    runsInWidget: true,
    fixedNow: new Date(2026, 11, 3, 14, 0, 0),
    initialFiles: beforeEnv.virtualFs,
    networkHandler: async () => {
      throw new Error("Simulated offline");
    },
  });
  await warmCacheEnv.exports.main();
  const warmTexts = collectTexts(warmCacheEnv.state.lastWidget);
  assert.ok(warmTexts.some((t) => t.includes("офлайн")));
  assert.ok(warmTexts.includes("Бизнес-планирование в ИТ"));
  console.log("[PASS] 4f. Offline warm-cache fallback verified");

  // 4g. Офлайн без кеша (холодный старт -> дружелюбная ошибка)
  const coldCacheEnv = createScriptableMocks({
    runsInWidget: true,
    fixedNow: new Date(2026, 11, 3, 14, 0, 0),
    networkHandler: async () => {
      throw new Error("Simulated offline");
    },
  });
  await coldCacheEnv.exports.main();
  const coldTexts = collectTexts(coldCacheEnv.state.lastWidget);
  assert.ok(coldTexts.includes("Не удалось загрузить расписание"));
  console.log("[PASS] 4g. Offline cold-cache error card verified");

  // 5. Уведомления об изменении расписания (дифф с кешем + отсутствие повтора)
  const modifiedWeek = JSON.parse(JSON.stringify(weekZnam));
  modifiedWeek.days["2026-12-03"][1].classroomDisplay = "999 C";
  modifiedWeek.days["2026-12-03"].pop(); // удалена 4-я пара (ООП)
  const seededCache = new Map([
    [
      "/local/cache/rsreu_schedule_5_103.json",
      JSON.stringify({ weeks: { "2026-11-30": modifiedWeek } }),
    ],
  ]);

  const notifEnv1 = createScriptableMocks({
    runsInWidget: true,
    fixedNow: new Date(2026, 11, 3, 12, 0, 0),
    initialFiles: seededCache,
  });
  await notifEnv1.exports.main();
  assert.equal(notifEnv1.state.notifications.length, 1, "Must fire exactly 1 notification on diff");
  const notif1 = notifEnv1.state.notifications[0];
  assert.ok(notif1.title.includes("Чт, 3 дек"), `Title: ${notif1.title}`);
  assert.ok(notif1.body.includes("999 C → 333 C"), `Body missing room diff: ${notif1.body}`);
  assert.ok(notif1.body.includes("+ 18:50 ООП"), `Body missing added lesson: ${notif1.body}`);
  assert.equal(notif1.openURL, "scriptable:///run?scriptName=RSREU_Schedule_4724&view=week");

  // Повторный запуск с уже обновлённым кешем -> 0 уведомлений
  const notifEnv2 = createScriptableMocks({
    runsInWidget: true,
    fixedNow: new Date(2026, 11, 3, 12, 30, 0),
    initialFiles: notifEnv1.virtualFs,
  });
  await notifEnv2.exports.main();
  assert.equal(notifEnv2.state.notifications.length, 0, "No duplicate notification after cache update");
  console.log("[PASS] 5. Schedule change Notification diff & deduplication verified");

  // 6. Тап по виджету (args.queryParameters.view === "week") -> WebView всей недели
  const weekViewEnv = createScriptableMocks({
    runsInWidget: false,
    fixedNow: new Date(2026, 11, 3, 16, 20, 0),
    args: { queryParameters: { view: "week" } },
  });
  await weekViewEnv.exports.main();
  assert.equal(weekViewEnv.state.webViews.length, 1);
  const wv = weekViewEnv.state.webViews[0];
  assert.equal(wv.presented, true);
  assert.ok(wv.loadedHtml && wv.loadedHtml.includes("знам."));
  assert.ok(wv.loadedHtml.includes("числ."));
  assert.ok(wv.loadedHtml.includes("data:image/jpeg;base64,"));
  assert.ok(wv.loadedHtml.includes("267 C"));
  assert.ok(wv.loadedHtml.includes("02/1 B"));
  assert.ok(wv.loadedHtml.includes("110 L"));
  assert.equal(
    wv.shouldAllowRequest({ url: "https://rasp.rsreu.ru/schedule-frame/group?faculty=5&group=103" }),
    false
  );
  assert.deepEqual(weekViewEnv.state.safariOpenedUrls, [
    "https://rasp.rsreu.ru/schedule-frame/group?faculty=5&group=103",
  ]);

  // Исполняем встроенный клиентский JS HTML-страницы и проверяем оба таба
  const scriptMatch = wv.loadedHtml.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, "Embedded client script must exist in HTML");
  const domEls = {
    "week-meta": { textContent: "" },
    "tab-current": { disabled: false, classList: { toggle() {} }, listeners: {}, addEventListener(e, fn) { this.listeners[e] = fn; } },
    "tab-next": { disabled: false, classList: { toggle() {} }, listeners: {}, addEventListener(e, fn) { this.listeners[e] = fn; } },
    app: { innerHTML: "" },
    "today-card": { scrollIntoView() {} },
  };
  const FixedHtmlDate = class extends Date {
    constructor(...a) { super(...(a.length === 0 ? [new Date(2026, 11, 3, 16, 20, 0).getTime()] : a)); }
    static now() { return new Date(2026, 11, 3, 16, 20, 0).getTime(); }
  };
  vm.runInNewContext(scriptMatch[1], {
    Date: FixedHtmlDate,
    setTimeout: () => {},
    setInterval: () => {},
    document: { getElementById: (id) => domEls[id] },
  });
  assert.ok(domEls["week-meta"].textContent.includes("знам."), domEls["week-meta"].textContent);
  assert.ok(domEls.app.innerHTML.includes("Понедельник, 30 ноя"));
  assert.ok(domEls.app.innerHTML.includes("Сегодня"));
  assert.ok(domEls.app.innerHTML.includes("ещё 35 мин"));
  assert.ok(domEls.app.innerHTML.includes("Выходной"));
  assert.equal(domEls["tab-next"].disabled, false);
  domEls["tab-next"].listeners.click();
  assert.ok(domEls["week-meta"].textContent.includes("числ."), domEls["week-meta"].textContent);
  assert.ok(domEls.app.innerHTML.includes("Понедельник, 7 дек"));
  console.log("[PASS] 6. Widget tap WebView full-week HTML, client JS & Safari interception verified");

  // 7. Предпросмотр в приложении (пункты 0, 2, 3)
  const p0 = createScriptableMocks({
    runsInWidget: false,
    fixedNow: new Date(2026, 11, 3, 14, 0, 0),
    alertChoice: 0,
  });
  await p0.exports.main();
  assert.equal(p0.state.webViews.length, 1);
  assert.equal(p0.state.webViews[0].presented, true);

  const p2 = createScriptableMocks({
    runsInWidget: false,
    fixedNow: new Date(2026, 11, 3, 10, 0, 0),
    alertChoice: 2,
  });
  await p2.exports.main();
  assert.equal(p2.state.presentedMedium, true);
  assert.ok(
    collectTexts(p2.state.lastPresentedWidget).includes("ещё 35 мин"),
    "Preview option 2 should simulate active lesson with ещё 35 мин"
  );

  const p3 = createScriptableMocks({
    runsInWidget: false,
    fixedNow: new Date(2026, 11, 3, 14, 0, 0),
    alertChoice: 3,
  });
  await p3.exports.main();
  assert.equal(p3.state.presentedMedium, true);
  assert.ok(
    collectTexts(p3.state.lastPresentedWidget).some((t) =>
      t.includes("Дальше: Пн, 11:40 (числ.)")
    ),
    "Preview option 3 should render weekend bunny + Monday next-week hint"
  );
  console.log("[PASS] 7. In-app preview menu options (0, 2, 3) verified");

  console.log("\nALL TESTS PASSED!");
}

runTests().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});

// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-purple; icon-glyph: calendar-alt;

/**
 * Виджет расписания РГРТУ (4x2 / Medium) для iOS Scriptable.
 * Группа 4724 (ИЭФ), автопереключение дня в 00:00, офлайн-кеш и мемный выходной.
 */

// ============================================================================
// НАСТРОЙКИ (можно редактировать под себя)
// ============================================================================
const CONFIG = {
  faculty: 5, // ИЭФ
  group: 103, // Группа 4724
  groupName: "4724",

  // Дни недели, которые всегда считаются выходными (0 = Вс, 1 = Пн, ..., 6 = Сб)
  hiddenWeekdays: [0, 6],

  // Предметы, которые нужно полностью скрыть (поиск по подстроке без учёта регистра)
  // Если в какой-то день остаётся только скрытый предмет (например, военка в среду),
  // этот день автоматически становится выходным.
  hiddenSubjects: ["военная подготовка"],

  // Словарик аккуратных сокращений для длинных названий предметов
  subjectAliases: {
    "Элективные дисциплины по физической культуре и спорту": "Физкультура",
    "Производственная практика/Технологическая практика": "Производ. / технол. практика",
    "Вычислительные системы, сети и телекоммуникации": "Выч. системы и сети",
    "Деловые коммуникации в профессиональной деятельности": "Деловые коммуникации",
    "Технологии разработки информационных систем": "Технологии разработки ИС",
    "Объектно-ориентированное программирование": "ООП",
    "Бизнес-планирование в ИТ-проектах": "Бизнес-планирование в ИТ",
  },

  // Убирать должности перед ФИО преподавателя (доц., ст. преп., асс. и т.д.)
  stripLecturerTitles: true,

  // Опциональное имя файла картинки в папке Scriptable (iCloud или локальной),
  // если захочется заменить встроенного зайку на свою картинку (например, "weekend.jpg")
  dayOffImageFile: "",

  // Режим картинки в выходной:
  // "card" — аккуратная карточка (зайка слева 4:3, текст справа, ничего не обрезается)
  // "full" — картинка на весь фон виджета с плашкой даты сверху
  dayOffImageMode: "card",

  // Уведомления iOS при изменении расписания на сегодня или завтра (по сравнению с кешем)
  enableChangeNotifications: true,

  // Для отладки прямо на рабочем столе: укажи дату "YYYY-MM-DD" (например, "2026-12-02"),
  // либо оставь null для обычной работы
  debugDate: null,
};


const BASE_SCHEDULE_URL = `https://rasp.rsreu.ru/schedule-frame/group?faculty=${CONFIG.faculty}&group=${CONFIG.group}`;

const WEEKDAYS_FULL = [
  "Воскресенье",
  "Понедельник",
  "Вторник",
  "Среда",
  "Четверг",
  "Пятница",
  "Суббота",
];

const WEEKDAYS_SHORT = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

const MONTHS_GENITIVE_SHORT = [
  "янв",
  "фев",
  "мар",
  "апр",
  "мая",
  "июн",
  "июл",
  "авг",
  "сен",
  "окт",
  "ноя",
  "дек",
];

// ============================================================================
// ЛОКАЛЬНЫЕ ДАТЫ (без UTC-сдвига после 00:00)
// ============================================================================
function pad2(n) {
  return String(n).padStart(2, "0");
}

function formatISO(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function parseISODate(iso) {
  const parts = String(iso).split("-").map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
}

function addDaysISO(iso, delta) {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + delta);
  return formatISO(d);
}

function getMondayISO(date) {
  const dow = date.getDay();
  const offset = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + offset,
    12,
    0,
    0,
    0
  );
  return formatISO(monday);
}

function formatRussianDateTitle(iso) {
  const d = parseISODate(iso);
  const weekday = WEEKDAYS_FULL[d.getDay()];
  const month = MONTHS_GENITIVE_SHORT[d.getMonth()];
  return `${weekday}, ${d.getDate()} ${month}`;
}

function pluralLessons(count) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} пара`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} пары`;
  return `${count} пар`;
}

function parseTimeMinutes(hhmm) {
  const m = String(hhmm || "").match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function formatRemainingTime(minutes) {
  if (!Number.isFinite(minutes) || minutes <= 0) return "";
  if (minutes < 60) return `ещё ${minutes} мин`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `ещё ${h} ч` : `ещё ${h}ч ${m}м`;
}

function computeRefreshDate(now, lessons) {
  const nowMs = now.getTime();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const midnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    1,
    0,
    0
  );
  const midnightMs = midnight.getTime();

  const candidates = [midnightMs, nowMs + 30 * 60 * 1000];

  if (Array.isArray(lessons)) {
    let hasActiveLesson = false;
    for (const lesson of lessons) {
      const startM = parseTimeMinutes(lesson.start);
      const endM = parseTimeMinutes(lesson.end);
      if (
        startM !== null &&
        endM !== null &&
        nowMinutes >= startM &&
        nowMinutes < endM
      ) {
        hasActiveLesson = true;
      }

      for (const timeStr of [lesson.start, lesson.end]) {
        const mins = parseTimeMinutes(timeStr);
        if (mins === null) continue;
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        const t = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate(),
          h,
          m,
          0,
          0
        ).getTime() + 60 * 1000;
        if (t > nowMs) {
          candidates.push(t);
        }
      }
    }
    if (hasActiveLesson) {
      candidates.push(nowMs + 10 * 60 * 1000);
    }
  }

  const futureCandidates = candidates.filter((t) => t > nowMs);
  const earliest = Math.min(...futureCandidates);
  const minAllowed = Math.min(midnightMs, nowMs + 5 * 60 * 1000);
  const clamped = Math.min(midnightMs, Math.max(minAllowed, earliest));
  return new Date(clamped);
}

// ============================================================================
// ПАРСЕР HTML И ОБЪЕДИНЕНИЕ ПОДГРУПП
// ============================================================================
function decodeHtmlEntities(str) {
  if (!str) return "";
  return str
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&laquo;/gi, "«")
    .replace(/&raquo;/gi, "»")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)));
}

function stripHtml(html) {
  return decodeHtmlEntities(String(html || "").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function stripTitle(name) {
  if (!CONFIG.stripLecturerTitles || !name) return name;
  let result = name.trim();
  const titleRe =
    /^(?:ст\.?\s*преп\.?|доц\.?|асс\.?|проф\.?|преп\.?|зав\.?\s*каф\.?|к\.?\s*[а-яё]+\.?\s*н\.?|д\.?\s*[а-яё]+\.?\s*н\.?)\s+/i;
  while (titleRe.test(result)) {
    result = result.replace(titleRe, "").trim();
  }
  return result;
}

function isHiddenSubject(subject) {
  const lower = String(subject || "").toLowerCase();
  return CONFIG.hiddenSubjects.some((pattern) =>
    lower.includes(String(pattern).toLowerCase())
  );
}

function applySubjectAlias(subject) {
  const clean = String(subject || "").replace(/\s+/g, " ").trim();
  const lower = clean.toLowerCase();
  const entries = Object.entries(CONFIG.subjectAliases || {});

  for (const [key, alias] of entries) {
    if (lower === key.toLowerCase().trim()) {
      return alias;
    }
  }
  for (const [key, alias] of entries) {
    if (lower.includes(key.toLowerCase().trim())) {
      return alias;
    }
  }
  return clean;
}

function resolveTypeCode(cellHtml, badgeText) {
  const classMatch = cellHtml.match(/schedule-lesson-type-(\d+)/i);
  if (classMatch) return Number(classMatch[1]);
  const lower = String(badgeText || "").toLowerCase();
  if (lower.includes("лек")) return 1;
  if (lower.includes("лаб")) return 2;
  if (lower.includes("упр")) return 3;
  return 0;
}

function formatLecturers(lecturers) {
  const unique = [];
  for (const l of lecturers) {
    const clean = l.trim();
    if (clean && !unique.includes(clean)) unique.push(clean);
  }
  if (unique.length === 0) return "";
  if (unique.length === 1) return unique[0];

  const surnames = [];
  for (const l of unique) {
    const surname = l.split(/\s+/)[0];
    if (surname && !surnames.includes(surname)) surnames.push(surname);
  }
  return surnames.join(" / ");
}

function parseCellDiv(divHtml, cellTypeCode) {
  const badgeMatch = divHtml.match(
    /<span[^>]*class="[^"]*schedule-lesson-type-badge[^"]*"[^>]*>([\s\S]*?)<\/span>/i
  );
  if (!badgeMatch) return null;

  const badge = stripHtml(badgeMatch[1]);
  const typeCode = cellTypeCode || resolveTypeCode(divHtml, badge);

  // Фрагмент после </span> и до первого <br> или <a> — здесь лежит название предмета
  const afterSpanIdx = badgeMatch.index + badgeMatch[0].length;
  const tailHtml = divHtml.slice(afterSpanIdx);
  const stopMatch = tailHtml.match(/<br\b|<a\b|,\s*ауд\./i);
  const rawSubjectHtml = stopMatch ? tailHtml.slice(0, stopMatch.index) : tailHtml;

  let rawSubject = stripHtml(rawSubjectHtml)
    .replace(/,?\s*п\.?\s*г\.?\s*\d+\s*,?/gi, " ")
    .replace(/\s+/g, " ")
    .replace(/^[,.;:\s]+|[,.;:\s]+$/g, "");

  if (!rawSubject || isHiddenSubject(rawSubject)) {
    return null;
  }

  const subject = applySubjectAlias(rawSubject);
  if (!subject || isHiddenSubject(subject)) {
    return null;
  }

  const lecturers = [];
  const lecturerRe = /<a\b[^>]*href="[^"]*\/lecturer\?[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
  let lm;
  while ((lm = lecturerRe.exec(divHtml)) !== null) {
    const name = stripTitle(stripHtml(lm[1]));
    if (name) lecturers.push(name);
  }

  const classrooms = [];
  const classroomRe = /<a\b[^>]*href="[^"]*\/classroom\?[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
  let cm;
  while ((cm = classroomRe.exec(divHtml)) !== null) {
    const room = stripHtml(cm[1]);
    if (room) classrooms.push(room);
  }

  return {
    badge,
    typeCode,
    subject,
    lecturers,
    classrooms,
  };
}

function parseCell(tdHtml, start, end) {
  if (!/schedule-lesson-type-badge/i.test(tdHtml)) {
    return [];
  }

  const cellTypeCode = resolveTypeCode(tdHtml, "");
  const divMatches = [...tdHtml.matchAll(/<div\b[^>]*>([\s\S]*?)<\/div>/gi)].map(
    (m) => m[1]
  );
  const chunks = divMatches.length > 0 ? divMatches : [tdHtml];

  const mergedMap = new Map();
  for (const chunk of chunks) {
    const parsed = parseCellDiv(chunk, cellTypeCode);
    if (!parsed) continue;

    const key = `${parsed.badge.toLowerCase()}|${parsed.subject.toLowerCase()}`;
    if (!mergedMap.has(key)) {
      mergedMap.set(key, {
        start,
        end,
        badge: parsed.badge,
        typeShort: parsed.badge.replace(/\.+$/, ""),
        typeCode: parsed.typeCode,
        subject: parsed.subject,
        lecturers: [...parsed.lecturers],
        classrooms: [...parsed.classrooms],
      });
    } else {
      const existing = mergedMap.get(key);
      for (const l of parsed.lecturers) {
        if (!existing.lecturers.includes(l)) existing.lecturers.push(l);
      }
      for (const c of parsed.classrooms) {
        if (!existing.classrooms.includes(c)) existing.classrooms.push(c);
      }
    }
  }

  return Array.from(mergedMap.values()).map((item) => ({
    start: item.start,
    end: item.end,
    badge: item.badge,
    typeShort: item.typeShort,
    typeCode: item.typeCode,
    subject: item.subject,
    lecturerDisplay: formatLecturers(item.lecturers),
    classroomDisplay: item.classrooms.join(", "),
  }));
}

function parseSelectedWeek(html, fallbackMondayISO) {
  let mondayISO = fallbackMondayISO;
  let weekType = "";

  const selectMatch = html.match(/<select\b[^>]*name="date"[^>]*>([\s\S]*?)<\/select>/i);
  const searchScope = selectMatch ? selectMatch[1] : html;
  const optionRe = /<option\b([^>]*)>([\s\S]*?)<\/option>/gi;
  let om;
  while ((om = optionRe.exec(searchScope)) !== null) {
    const attrs = om[1];
    if (!/\bselected\b/i.test(attrs)) continue;
    const valMatch = attrs.match(/value="(\d{4}-\d{2}-\d{2})"/i);
    if (valMatch) {
      mondayISO = valMatch[1];
    }
    const label = stripHtml(om[2]).toLowerCase();
    if (label.includes("числ.")) weekType = "числ.";
    else if (label.includes("знам.")) weekType = "знам.";
    break;
  }

  return { mondayISO, weekType };
}

function parseScheduleHtml(html, fallbackMondayISO) {
  const { mondayISO, weekType } = parseSelectedWeek(html, fallbackMondayISO);
  const tableMatch = html.match(/<table\b[\s\S]*?<\/table>/i);
  if (!tableMatch) {
    return { mondayISO, weekType, hasTable: false, days: {} };
  }

  const days = {};
  for (let c = 1; c <= 6; c++) {
    days[addDaysISO(mondayISO, c - 1)] = [];
  }

  const rows = [...tableMatch[0].matchAll(/<tr\b[\s\S]*?<\/tr>/gi)].map((m) => m[0]);
  for (let r = 1; r < rows.length; r++) {
    const tds = [...rows[r].matchAll(/<td\b[\s\S]*?<\/td>/gi)].map((m) => m[0]);
    if (tds.length < 2) continue;

    const timeText = stripHtml(tds[0]);
    const times = timeText.match(/\d{2}:\d{2}/g) || [];
    const start = times[0] || "";
    const end = times[1] || "";

    for (let c = 1; c < tds.length && c <= 6; c++) {
      const dayISO = addDaysISO(mondayISO, c - 1);
      const lessons = parseCell(tds[c], start, end);
      if (lessons.length > 0) {
        days[dayISO].push(...lessons);
      }
    }
  }

  return {
    mondayISO,
    weekType,
    hasTable: true,
    days,
  };
}

// ============================================================================
// ЗАГРУЗКА ДАННЫХ И ЛОКАЛЬНЫЙ ОФЛАЙН-КЕШ
// ============================================================================
function getCachePath() {
  const fm = FileManager.local();
  return fm.joinPath(
    fm.cacheDirectory(),
    `rsreu_schedule_${CONFIG.faculty}_${CONFIG.group}.json`
  );
}

function readCachedWeek(targetMondayISO) {
  try {
    const fm = FileManager.local();
    const path = getCachePath();
    if (!fm.fileExists(path)) return null;
    const raw = fm.readString(path);
    const parsed = JSON.parse(raw);
    if (parsed && parsed.weeks && parsed.weeks[targetMondayISO]) {
      return parsed.weeks[targetMondayISO];
    }
    if (parsed && parsed.mondayISO === targetMondayISO && parsed.days) {
      return parsed;
    }
    return null;
  } catch (_) {
    return null;
  }
}

function writeCachedWeek(weekData) {
  try {
    const fm = FileManager.local();
    const path = getCachePath();
    let store = { weeks: {} };
    if (fm.fileExists(path)) {
      try {
        const existing = JSON.parse(fm.readString(path));
        if (existing && existing.weeks && typeof existing.weeks === "object") {
          store = existing;
        }
      } catch (_) {
        store = { weeks: {} };
      }
    }
    store.weeks[weekData.mondayISO] = weekData;

    // Храним до 4 последних недель (текущая + следующая помещаются одновременно)
    const keys = Object.keys(store.weeks).sort();
    while (keys.length > 4) {
      const oldest = keys.shift();
      delete store.weeks[oldest];
    }

    fm.writeString(path, JSON.stringify(store));
  } catch (_) {
    // Ошибка записи кеша не должна ломать отрисовку виджета
  }
}

function getWidgetOpenUrl() {
  const scriptName =
    typeof Script !== "undefined" && typeof Script.name === "function"
      ? Script.name()
      : "RSREU_Schedule_4724";
  return `scriptable:///run?scriptName=${encodeURIComponent(scriptName)}&view=week`;
}

// ============================================================================
// ОТСЛЕЖИВАНИЕ ИЗМЕНЕНИЙ И УВЕДОМЛЕНИЯ iOS
// ============================================================================
function lessonFingerprint(l) {
  return [
    l.start || "",
    l.end || "",
    l.typeShort || "",
    l.subject || "",
    l.classroomDisplay || "",
    l.lecturerDisplay || "",
  ].join("|");
}

function formatSlotAdded(l) {
  return `+ ${l.start} ${l.subject}${l.classroomDisplay ? ` (${l.classroomDisplay})` : ""}`;
}

function formatSlotRemoved(l) {
  return `− ${l.start} ${l.subject}`;
}

function diffDayLessons(oldLessons, newLessons) {
  const oldList = oldLessons || [];
  const newList = newLessons || [];
  if (oldList.map(lessonFingerprint).join(";;") === newList.map(lessonFingerprint).join(";;")) {
    return [];
  }

  const oldByStart = new Map();
  for (const l of oldList) {
    if (!oldByStart.has(l.start)) oldByStart.set(l.start, []);
    oldByStart.get(l.start).push(l);
  }
  const newByStart = new Map();
  for (const l of newList) {
    if (!newByStart.has(l.start)) newByStart.set(l.start, []);
    newByStart.get(l.start).push(l);
  }

  const starts = Array.from(new Set([...oldByStart.keys(), ...newByStart.keys()])).sort();
  const lines = [];

  for (const start of starts) {
    const oldSlot = oldByStart.get(start) || [];
    const newSlot = newByStart.get(start) || [];
    if (oldSlot.map(lessonFingerprint).join(";;") === newSlot.map(lessonFingerprint).join(";;")) {
      continue;
    }

    if (oldSlot.length === 0) {
      for (const l of newSlot) lines.push(formatSlotAdded(l));
      continue;
    }

    if (newSlot.length === 0) {
      for (const l of oldSlot) lines.push(formatSlotRemoved(l));
      continue;
    }

    if (oldSlot.length === 1 && newSlot.length === 1) {
      const o = oldSlot[0];
      const n = newSlot[0];
      if (o.subject === n.subject) {
        let changed = false;
        if (o.classroomDisplay !== n.classroomDisplay) {
          lines.push(
            `${start} ${n.subject}: ауд. ${o.classroomDisplay || "—"} → ${n.classroomDisplay || "—"}`
          );
          changed = true;
        }
        if (o.lecturerDisplay !== n.lecturerDisplay) {
          lines.push(
            `${start} ${n.subject}: ${o.lecturerDisplay || "—"} → ${n.lecturerDisplay || "—"}`
          );
          changed = true;
        }
        if (o.typeShort !== n.typeShort) {
          lines.push(`${start} ${n.subject}: ${o.typeShort} → ${n.typeShort}`);
          changed = true;
        }
        if (!changed) {
          lines.push(`${start} ${n.subject}: обновлено время`);
        }
      } else {
        lines.push(
          `${start}: ${o.subject} → ${n.subject}${n.classroomDisplay ? ` (${n.classroomDisplay})` : ""}`
        );
      }
      continue;
    }

    const oldCounts = new Map();
    for (const l of oldSlot) {
      const fp = lessonFingerprint(l);
      oldCounts.set(fp, (oldCounts.get(fp) || 0) + 1);
    }
    const newCounts = new Map();
    for (const l of newSlot) {
      const fp = lessonFingerprint(l);
      newCounts.set(fp, (newCounts.get(fp) || 0) + 1);
    }

    for (const l of oldSlot) {
      const fp = lessonFingerprint(l);
      const rem = newCounts.get(fp) || 0;
      if (rem > 0) {
        newCounts.set(fp, rem - 1);
      } else {
        lines.push(formatSlotRemoved(l));
      }
    }
    for (const l of newSlot) {
      const fp = lessonFingerprint(l);
      const rem = oldCounts.get(fp) || 0;
      if (rem > 0) {
        oldCounts.set(fp, rem - 1);
      } else {
        lines.push(formatSlotAdded(l));
      }
    }
  }

  return lines;
}

function diffWeekSchedules(prevWeek, newWeek, todayISO) {
  if (!prevWeek || !newWeek || prevWeek.mondayISO !== newWeek.mondayISO) {
    return [];
  }
  if (!prevWeek.days || !newWeek.days) return [];

  const targetDates = [todayISO, addDaysISO(todayISO, 1)];
  const changes = [];

  for (const iso of targetDates) {
    if (!Object.prototype.hasOwnProperty.call(newWeek.days, iso)) continue;
    const d = parseISODate(iso);
    const dow = d.getDay();
    if (CONFIG.hiddenWeekdays.includes(dow)) continue;

    const lines = diffDayLessons(prevWeek.days[iso] || [], newWeek.days[iso] || []);
    if (lines.length > 0) {
      const shortDateLabel = `${WEEKDAYS_SHORT[dow]}, ${d.getDate()} ${MONTHS_GENITIVE_SHORT[d.getMonth()]}`;
      changes.push({ iso, shortDateLabel, lines });
    }
  }

  return changes;
}

async function sendChangeNotification(changes) {
  if (!CONFIG.enableChangeNotifications || !Array.isArray(changes) || changes.length === 0) {
    return;
  }
  if (typeof Notification === "undefined") return;

  try {
    const n = new Notification();
    n.title =
      changes.length === 1
        ? `Изменение расписания (${changes[0].shortDateLabel})`
        : `Изменение расписания · гр. ${CONFIG.groupName}`;

    const bodyLines = [];
    for (const ch of changes) {
      for (const line of ch.lines) {
        bodyLines.push(changes.length > 1 ? `${ch.shortDateLabel}: ${line}` : line);
      }
    }
    if (bodyLines.length > 5) {
      n.body = [...bodyLines.slice(0, 5), "…"].join("\n");
    } else {
      n.body = bodyLines.join("\n");
    }

    n.sound = "default";
    n.openURL = getWidgetOpenUrl();
    await n.schedule();
  } catch (_) {
    // Ошибка уведомления не должна ломать обновление виджета
  }
}

async function fetchHtml(url) {
  const req = new Request(url);
  req.timeoutInterval = 8;
  return await req.loadString();
}

async function fetchWeekSchedule(mondayISO, options = {}) {
  const {
    allowFallback = true,
    checkNotifications = false,
    todayISO = null,
  } = options;
  const primaryUrl = `${BASE_SCHEDULE_URL}&date=${mondayISO}`;
  try {
    let html = await fetchHtml(primaryUrl);
    if ((!html || !/<table\b[\s\S]*?<\/table>/i.test(html)) && allowFallback) {
      html = await fetchHtml(BASE_SCHEDULE_URL);
    }
    if (!html) {
      throw new Error("Empty response");
    }
    const parsed = parseScheduleHtml(html, mondayISO);
    if (!parsed.hasTable) {
      throw new Error("Schedule table not found");
    }

    if (checkNotifications && todayISO) {
      const prevWeek = readCachedWeek(parsed.mondayISO);
      if (prevWeek) {
        const changes = diffWeekSchedules(prevWeek, parsed, todayISO);
        await sendChangeNotification(changes);
      }
    }

    writeCachedWeek(parsed);
    return { weekData: parsed, isFromCache: false, error: null };
  } catch (err) {
    const cached = readCachedWeek(mondayISO);
    if (cached) {
      return { weekData: cached, isFromCache: true, error: null };
    }
    return {
      weekData: null,
      isFromCache: false,
      error: err && err.message ? err.message : "Network error",
    };
  }
}

// ============================================================================
// ЗАГРУЗКА КАРТИНКИ ВЫХОДНОГО ДНЯ
// ============================================================================
function tryLoadCustomImageFromFile(filename) {
  if (!filename) return null;

  try {
    const icloud = FileManager.iCloud();
    const icloudPath = icloud.joinPath(icloud.documentsDirectory(), filename);
    if (icloud.fileExists(icloudPath)) {
      return icloud.readImage(icloudPath);
    }
  } catch (_) {
    // iCloud может быть недоступен в некоторых конфигурациях
  }

  try {
    const local = FileManager.local();
    const localPath = local.joinPath(local.documentsDirectory(), filename);
    if (local.fileExists(localPath)) {
      return local.readImage(localPath);
    }
  } catch (_) {
    // Игнорируем ошибку локального чтения и откатываемся на встроенного зайку
  }

  return null;
}

function loadDayOffImage() {
  if (CONFIG.dayOffImageFile) {
    const custom = tryLoadCustomImageFromFile(CONFIG.dayOffImageFile);
    if (custom) return custom;
  }

  try {
    if (!DAY_OFF_IMAGE_BASE64 || DAY_OFF_IMAGE_BASE64.startsWith("__")) {
      return null;
    }
    const data = Data.fromBase64String(DAY_OFF_IMAGE_BASE64);
    if (!data) return null;
    return Image.fromData(data);
  } catch (_) {
    return null;
  }
}

// ============================================================================
// ЛОГИКА ОТОБРАЖЕНИЯ ДНЯ И ОТРИСОВКА ВИДЖЕТА 4x2
// ============================================================================
function getLessonStatus(lesson, isActualToday, nowMinutes) {
  if (!isActualToday) return "upcoming";
  const startM = parseTimeMinutes(lesson.start);
  const endM = parseTimeMinutes(lesson.end);
  if (startM === null) return "upcoming";
  if (endM !== null && nowMinutes >= endM) return "past";
  if (endM !== null && nowMinutes >= startM && nowMinutes < endM) return "current";
  if (endM === null && nowMinutes >= startM + 95) return "past";
  return "upcoming";
}

function getTypeAccentColor(typeCode, isPast) {
  let light = "#FF9500";
  let dark = "#FF9F0A";
  if (typeCode === 1) {
    light = "#007AFF";
    dark = "#0A84FF";
  } else if (typeCode === 2) {
    light = "#AF52DE";
    dark = "#BF5AF2";
  } else if (typeCode === 3) {
    light = "#34C759";
    dark = "#30D158";
  }
  return Color.dynamic(
    new Color(light, isPast ? 0.35 : 1),
    new Color(dark, isPast ? 0.35 : 1)
  );
}

function getTypeTintColor(typeCode) {
  let light = "#FF9500";
  let lightAlpha = 0.12;
  let dark = "#FF9F0A";
  if (typeCode === 1) {
    light = "#007AFF";
    lightAlpha = 0.11;
    dark = "#0A84FF";
  } else if (typeCode === 2) {
    light = "#AF52DE";
    lightAlpha = 0.11;
    dark = "#BF5AF2";
  } else if (typeCode === 3) {
    light = "#34C759";
    lightAlpha = 0.12;
    dark = "#30D158";
  }
  return Color.dynamic(new Color(light, lightAlpha), new Color(dark, 0.22));
}

function findNextWorkday(weekData, nextWeekData, targetISO) {
  const candidates = [];
  if (weekData && weekData.days) {
    candidates.push({ data: weekData, isNextWeek: false });
  }
  if (nextWeekData && nextWeekData.days) {
    candidates.push({ data: nextWeekData, isNextWeek: true });
  }

  for (const entry of candidates) {
    const sortedDates = Object.keys(entry.data.days).sort();
    for (const iso of sortedDates) {
      if (iso <= targetISO) continue;
      const dow = parseISODate(iso).getDay();
      if (CONFIG.hiddenWeekdays.includes(dow)) continue;
      const dayLessons = entry.data.days[iso] || [];
      if (dayLessons.length > 0) {
        return {
          iso,
          weekdayShort: WEEKDAYS_SHORT[dow],
          firstStart: dayLessons[0].start,
          weekType: entry.isNextWeek ? entry.data.weekType || "" : "",
          isNextWeek: entry.isNextWeek,
        };
      }
    }
  }
  return null;
}

function formatNextWorkdayHint(nextWorkday) {
  if (!nextWorkday) return "";
  if (nextWorkday.isNextWeek && nextWorkday.weekType) {
    return `Дальше: ${nextWorkday.weekdayShort}, ${nextWorkday.firstStart} (${nextWorkday.weekType})`;
  }
  return `Дальше: ${nextWorkday.weekdayShort}, ${nextWorkday.firstStart}`;
}

function selectVisibleLessons(lessons, isActualToday, nowMinutes) {
  if (lessons.length <= 4) {
    return { visible: lessons, truncated: false };
  }
  if (!isActualToday) {
    return { visible: lessons.slice(0, 4), truncated: true };
  }
  const activeOrUpcomingIdx = lessons.findIndex(
    (l) => getLessonStatus(l, true, nowMinutes) !== "past"
  );
  if (activeOrUpcomingIdx === -1) {
    return { visible: lessons.slice(-4), truncated: true };
  }
  const startIdx = Math.min(activeOrUpcomingIdx, lessons.length - 4);
  return { visible: lessons.slice(startIdx, startIdx + 4), truncated: true };
}

function renderErrorWidget(widget, targetISO, errorText) {
  const primary = Color.dynamic(new Color("#111113"), new Color("#F5F5F7"));
  const secondary = Color.dynamic(new Color("#6E6E73"), new Color("#98989D"));
  const accent = Color.dynamic(new Color("#007AFF"), new Color("#0A84FF"));

  widget.setPadding(12, 14, 12, 14);

  const header = widget.addStack();
  header.layoutHorizontally();
  const title = header.addText(formatRussianDateTitle(targetISO));
  title.font = Font.boldSystemFont(13);
  title.textColor = primary;
  header.addSpacer();
  const grp = header.addText(`гр. ${CONFIG.groupName}`);
  grp.font = Font.mediumSystemFont(11);
  grp.textColor = secondary;

  widget.addSpacer();

  const msg = widget.addText("Не удалось загрузить расписание");
  msg.font = Font.semiboldSystemFont(14);
  msg.textColor = primary;

  widget.addSpacer(4);

  const hint = widget.addText("Нажми, чтобы открыть расписание");
  hint.font = Font.mediumSystemFont(12);
  hint.textColor = accent;

  if (errorText) {
    widget.addSpacer(4);
    const detail = widget.addText(errorText);
    detail.font = Font.systemFont(10);
    detail.textColor = secondary;
    detail.lineLimit = 1;
  }

  widget.addSpacer();
}

function renderDayOffWidget(
  widget,
  targetISO,
  weekData,
  nextWeekData,
  isFromCache,
  dayOffImage
) {
  const primary = Color.dynamic(new Color("#111113"), new Color("#F5F5F7"));
  const secondary = Color.dynamic(new Color("#6E6E73"), new Color("#98989D"));
  const muted = Color.dynamic(new Color("#AEAEB2"), new Color("#636366"));

  const dateTitle = formatRussianDateTitle(targetISO);
  const nextWorkday = findNextWorkday(weekData, nextWeekData, targetISO);
  const nextHint = formatNextWorkdayHint(nextWorkday);

  if (CONFIG.dayOffImageMode === "full" && dayOffImage) {
    widget.backgroundImage = dayOffImage;
    widget.setPadding(10, 12, 10, 12);

    const topRow = widget.addStack();
    topRow.layoutHorizontally();

    const pill = topRow.addStack();
    pill.layoutVertically();
    pill.backgroundColor = new Color("#000000", 0.58);
    pill.cornerRadius = 10;
    pill.setPadding(6, 10, 6, 10);

    const badgeTitle = pill.addText(`${dateTitle} · Выходной`);
    badgeTitle.font = Font.boldSystemFont(12);
    badgeTitle.textColor = Color.white();

    if (nextHint) {
      const sub = pill.addText(nextHint);
      sub.font = Font.mediumSystemFont(10);
      sub.textColor = new Color("#E5E5EA");
    }

    topRow.addSpacer();
    widget.addSpacer();
    return;
  }

  // Режим "card": 4:3 зайка слева + чистый блок статуса справа
  widget.setPadding(10, 12, 10, 12);
  const row = widget.addStack();
  row.layoutHorizontally();
  row.centerAlignContent();

  if (dayOffImage) {
    const imgView = row.addImage(dayOffImage);
    imgView.imageSize = new Size(166, 125);
    imgView.cornerRadius = 12;
    imgView.applyFittingContentMode();
    row.addSpacer(12);
  }

  const info = row.addStack();
  info.layoutVertically();

  const dateText = info.addText(dateTitle);
  dateText.font = Font.semiboldSystemFont(12);
  dateText.textColor = secondary;
  dateText.lineLimit = 1;
  dateText.minimumScaleFactor = 0.85;

  info.addSpacer(4);

  const titleText = info.addText("Выходной");
  titleText.font = Font.boldSystemFont(20);
  titleText.textColor = primary;
  titleText.lineLimit = 1;
  titleText.minimumScaleFactor = 0.85;

  info.addSpacer(2);

  const subText = info.addText("Пар нет");
  subText.font = Font.mediumSystemFont(13);
  subText.textColor = secondary;

  if (nextHint) {
    info.addSpacer(8);
    const footerParts = [nextHint];
    if (isFromCache) footerParts.push("офлайн");
    const nextText = info.addText(footerParts.join(" · "));
    nextText.font = Font.systemFont(10.5);
    nextText.textColor = muted;
    nextText.lineLimit = 1;
    nextText.minimumScaleFactor = 0.82;
  } else if (isFromCache) {
    info.addSpacer(8);
    const offlineText = info.addText("офлайн");
    offlineText.font = Font.systemFont(10.5);
    offlineText.textColor = muted;
  }

  row.addSpacer();
}

function renderWorkdayWidget(
  widget,
  targetISO,
  lessons,
  weekType,
  isFromCache,
  isActualToday,
  nowMinutes
) {
  const primary = Color.dynamic(new Color("#111113"), new Color("#F5F5F7"));
  const secondary = Color.dynamic(new Color("#6E6E73"), new Color("#98989D"));
  const muted = Color.dynamic(new Color("#AEAEB2"), new Color("#636366"));

  const { visible } = selectVisibleLessons(lessons, isActualToday, nowMinutes);
  const compact = visible.length >= 4;
  const hasCurrent = visible.some(
    (l) => getLessonStatus(l, isActualToday, nowMinutes) === "current"
  );
  const topBottomPad = compact && hasCurrent ? 7 : 9;

  widget.setPadding(topBottomPad, 8, topBottomPad, 8);

  const header = widget.addStack();
  header.layoutHorizontally();
  header.centerAlignContent();
  header.setPadding(0, 5, 0, 5);

  const dateText = header.addText(formatRussianDateTitle(targetISO));
  dateText.font = Font.boldSystemFont(13);
  dateText.textColor = primary;
  dateText.lineLimit = 1;

  header.addSpacer();

  const metaParts = [];
  if (isFromCache) metaParts.push("офлайн");
  if (weekType) metaParts.push(weekType);
  metaParts.push(pluralLessons(lessons.length));

  const metaText = header.addText(metaParts.join(" · "));
  metaText.font = Font.mediumSystemFont(10.5);
  metaText.textColor = secondary;
  metaText.lineLimit = 1;

  widget.addSpacer(compact ? (hasCurrent ? 3 : 4) : 7);

  for (let i = 0; i < visible.length; i++) {
    const lesson = visible[i];
    const status = getLessonStatus(lesson, isActualToday, nowMinutes);
    const isPast = status === "past";
    const isCurrent = status === "current";
    const typeAccent = getTypeAccentColor(lesson.typeCode, false);

    const row = widget.addStack();
    row.layoutHorizontally();
    row.centerAlignContent();
    row.setPadding(isCurrent ? 3 : 0, 5, isCurrent ? 3 : 0, 6);
    if (isCurrent) {
      row.backgroundColor = getTypeTintColor(lesson.typeCode);
      row.cornerRadius = 8;
    }

    const timeStack = row.addStack();
    timeStack.layoutVertically();
    timeStack.size = new Size(38, 0);

    const timeText = timeStack.addText(lesson.start || "--:--");
    timeText.font = Font.semiboldSystemFont(11.5);
    timeText.textColor = isCurrent ? typeAccent : isPast ? muted : primary;
    timeText.lineLimit = 1;
    timeText.minimumScaleFactor = 0.85;

    row.addSpacer(5);

    const bar = row.addStack();
    bar.size = new Size(3, compact ? 24 : 25);
    bar.cornerRadius = 1.5;
    bar.backgroundColor = getTypeAccentColor(lesson.typeCode, isPast);

    row.addSpacer(7);

    const details = row.addStack();
    details.layoutVertically();

    const endM = parseTimeMinutes(lesson.end);
    const remText =
      isCurrent && endM !== null && endM > nowMinutes
        ? formatRemainingTime(endM - nowMinutes)
        : "";

    const titleRow = details.addStack();
    titleRow.layoutHorizontally();
    titleRow.centerAlignContent();

    const subjText = titleRow.addText(lesson.subject);
    subjText.font = Font.semiboldSystemFont(11.5);
    subjText.textColor = isPast ? muted : primary;
    subjText.lineLimit = 1;
    subjText.minimumScaleFactor = 0.8;

    if (remText) {
      titleRow.addSpacer();
      const statusText = titleRow.addText(remText);
      statusText.font = Font.semiboldSystemFont(9.5);
      statusText.textColor = typeAccent;
      statusText.lineLimit = 1;
      statusText.minimumScaleFactor = 0.9;
    }

    const subParts = [lesson.typeShort, lesson.classroomDisplay, lesson.lecturerDisplay].filter(
      Boolean
    );
    if (subParts.length > 0) {
      const subText = details.addText(subParts.join(" · "));
      subText.font = Font.systemFont(9.5);
      subText.textColor = isPast ? muted : secondary;
      subText.lineLimit = 1;
      subText.minimumScaleFactor = 0.85;
    }

    if (!remText) {
      row.addSpacer();
    }

    if (i < visible.length - 1) {
      widget.addSpacer(compact ? (hasCurrent ? 2 : 3) : 6);
    }
  }

  widget.addSpacer();
}

function buildWidget(ctx) {
  const {
    targetISO,
    now,
    weekData,
    nextWeekData,
    isFromCache,
    error,
    isActualToday,
    dayOffImage,
    forceDayOff,
  } = ctx;

  const widget = new ListWidget();
  widget.backgroundColor = Color.dynamic(new Color("#FFFFFF"), new Color("#1C1C1E"));
  widget.url = getWidgetOpenUrl();

  const dow = parseISODate(targetISO).getDay();
  const isHiddenWeekday = CONFIG.hiddenWeekdays.includes(dow);
  const lessons =
    !isHiddenWeekday && weekData && weekData.days && weekData.days[targetISO]
      ? weekData.days[targetISO]
      : [];

  widget.refreshAfterDate = computeRefreshDate(now, isActualToday ? lessons : []);

  if (isHiddenWeekday || forceDayOff) {
    renderDayOffWidget(
      widget,
      targetISO,
      weekData,
      nextWeekData || null,
      isFromCache,
      dayOffImage
    );
    return widget;
  }

  if (!weekData) {
    renderErrorWidget(widget, targetISO, error);
    return widget;
  }

  if (lessons.length === 0) {
    renderDayOffWidget(
      widget,
      targetISO,
      weekData,
      nextWeekData || null,
      isFromCache,
      dayOffImage
    );
    return widget;
  }

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  renderWorkdayWidget(
    widget,
    targetISO,
    lessons,
    weekData.weekType,
    isFromCache,
    isActualToday,
    nowMinutes
  );
  return widget;
}

// ============================================================================
// ЭКРАН ВСЕЙ НЕДЕЛИ (HTML / WEBVIEW ПО НАЖАТИЮ НА ВИДЖЕТ)
// ============================================================================
function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function renderFullWeekHtml({
  currentWeek,
  nextWeek,
  todayISO,
  now,
  dayOffImageBase64,
  isFromCache,
}) {
  const payload = {
    groupName: CONFIG.groupName,
    todayISO,
    initialNowMs: now ? now.getTime() : Date.now(),
    hiddenWeekdays: CONFIG.hiddenWeekdays,
    isFromCache: Boolean(isFromCache),
    baseUrl: BASE_SCHEDULE_URL,
    currentWeek: currentWeek || null,
    nextWeek: nextWeek || null,
    dayOffImageDataUri:
      dayOffImageBase64 && !dayOffImageBase64.startsWith("__")
        ? `data:image/jpeg;base64,${dayOffImageBase64}`
        : "",
  };

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Расписание РГРТУ · гр. ${escapeHtml(CONFIG.groupName)}</title>
<style>
  :root {
    --bg: #F2F2F7;
    --card: #FFFFFF;
    --header-bg: rgba(242, 242, 247, 0.84);
    --text: #111113;
    --secondary: #6E6E73;
    --muted: #8E8E93;
    --sep: rgba(60, 60, 67, 0.12);
    --seg-bg: rgba(118, 118, 128, 0.12);
    --seg-active: #FFFFFF;
    --blue: #007AFF;
    --purple: #AF52DE;
    --green: #34C759;
    --orange: #FF9500;
    --blue-tint: rgba(0, 122, 255, 0.10);
    --purple-tint: rgba(175, 82, 222, 0.10);
    --green-tint: rgba(52, 199, 89, 0.12);
    --orange-tint: rgba(255, 149, 0, 0.12);
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #000000;
      --card: #1C1C1E;
      --header-bg: rgba(28, 28, 30, 0.84);
      --text: #F5F5F7;
      --secondary: #98989D;
      --muted: #636366;
      --sep: rgba(255, 255, 255, 0.10);
      --seg-bg: rgba(118, 118, 128, 0.24);
      --seg-active: #2C2C2E;
      --blue: #0A84FF;
      --purple: #BF5AF2;
      --green: #30D158;
      --orange: #FF9F0A;
      --blue-tint: rgba(10, 132, 255, 0.20);
      --purple-tint: rgba(191, 90, 242, 0.20);
      --green-tint: rgba(48, 209, 88, 0.20);
      --orange-tint: rgba(255, 159, 10, 0.20);
    }
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  body {
    margin: 0;
    padding: 0 0 calc(28px + env(safe-area-inset-bottom));
    background: var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .top-bar {
    position: sticky;
    top: 0;
    z-index: 20;
    background: var(--header-bg);
    backdrop-filter: blur(18px);
    -webkit-backdrop-filter: blur(18px);
    border-bottom: 1px solid var(--sep);
    padding: calc(12px + env(safe-area-inset-top)) 16px 12px;
  }
  .title-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 10px;
  }
  .title-row h1 {
    margin: 0;
    font-size: 20px;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  .week-meta {
    font-size: 12.5px;
    color: var(--secondary);
    font-weight: 500;
    white-space: nowrap;
  }
  .segmented {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 2px;
    padding: 2px;
    border-radius: 10px;
    background: var(--seg-bg);
  }
  .seg-btn {
    border: none;
    background: transparent;
    color: var(--text);
    font: 600 13.5px/1 -apple-system, BlinkMacSystemFont, sans-serif;
    padding: 8px 10px;
    border-radius: 8px;
    cursor: pointer;
    transition: background 0.18s ease, opacity 0.18s ease;
  }
  .seg-btn.active {
    background: var(--seg-active);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.10);
  }
  .seg-btn:disabled {
    opacity: 0.42;
    cursor: default;
  }
  .container {
    max-width: 600px;
    margin: 0 auto;
    padding: 12px 14px 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .day-card {
    background: var(--card);
    border-radius: 16px;
    padding: 13px 14px;
    border: 1.5px solid transparent;
  }
  .day-card.today {
    border-color: var(--blue);
  }
  .day-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 10px;
  }
  .day-title {
    font-size: 16px;
    font-weight: 700;
    letter-spacing: -0.01em;
  }
  .day-badge {
    font-size: 12px;
    font-weight: 600;
    color: var(--secondary);
  }
  .day-badge.today-pill {
    color: #FFFFFF;
    background: var(--blue);
    padding: 3px 9px;
    border-radius: 999px;
  }
  .lessons {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .lesson {
    display: flex;
    align-items: stretch;
    gap: 10px;
    padding: 7px 8px;
    border-radius: 10px;
  }
  .lesson.past {
    opacity: 0.48;
  }
  .lesson.current.t1 { background: var(--blue-tint); }
  .lesson.current.t2 { background: var(--purple-tint); }
  .lesson.current.t3 { background: var(--green-tint); }
  .lesson.current.t0 { background: var(--orange-tint); }
  .time-col {
    width: 44px;
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .t-start {
    font-size: 13.5px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .t-end {
    font-size: 11px;
    color: var(--secondary);
    font-variant-numeric: tabular-nums;
    margin-top: 1px;
  }
  .lesson.current.t1 .t-start, .lesson.current.t1 .rem-badge { color: var(--blue); }
  .lesson.current.t2 .t-start, .lesson.current.t2 .rem-badge { color: var(--purple); }
  .lesson.current.t3 .t-start, .lesson.current.t3 .rem-badge { color: var(--green); }
  .lesson.current.t0 .t-start, .lesson.current.t0 .rem-badge { color: var(--orange); }
  .bar {
    width: 3.5px;
    border-radius: 2px;
    flex-shrink: 0;
  }
  .t1 .bar { background: var(--blue); }
  .t2 .bar { background: var(--purple); }
  .t3 .bar { background: var(--green); }
  .t0 .bar { background: var(--orange); }
  .info-col {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
  }
  .subj-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }
  .subj {
    font-size: 14.5px;
    font-weight: 600;
    line-height: 1.25;
  }
  .rem-badge {
    flex-shrink: 0;
    font-size: 12px;
    font-weight: 700;
  }
  .sub {
    font-size: 12.5px;
    color: var(--secondary);
    line-height: 1.3;
  }
  .dayoff-body {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .dayoff-img {
    width: 96px;
    height: 72px;
    object-fit: cover;
    border-radius: 10px;
    flex-shrink: 0;
  }
  .dayoff-title {
    font-size: 16px;
    font-weight: 700;
  }
  .dayoff-sub {
    font-size: 13px;
    color: var(--secondary);
    margin-top: 2px;
  }
  .footer-note {
    text-align: center;
    font-size: 12.5px;
    color: var(--secondary);
    margin: 4px 0 2px;
  }
  .origin-btn {
    display: block;
    text-align: center;
    text-decoration: none;
    background: var(--card);
    color: var(--blue);
    font-size: 14.5px;
    font-weight: 600;
    padding: 13px 16px;
    border-radius: 14px;
    border: 1px solid var(--sep);
  }
  .empty-card {
    background: var(--card);
    border-radius: 16px;
    padding: 24px 18px;
    text-align: center;
  }
  .empty-card p {
    color: var(--secondary);
    margin: 6px 0 0;
    font-size: 14px;
  }
</style>
</head>
<body>
  <header class="top-bar">
    <div class="title-row">
      <h1>Группа ${escapeHtml(CONFIG.groupName)}</h1>
      <div class="week-meta" id="week-meta"></div>
    </div>
    <div class="segmented">
      <button class="seg-btn active" id="tab-current" type="button">Текущая</button>
      <button class="seg-btn" id="tab-next" type="button">Следующая</button>
    </div>
  </header>
  <main class="container" id="app"></main>
<script>
const DATA = ${safeJsonForScript(payload)};
const WEEKDAYS_FULL = ["Воскресенье", "Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота"];
const MONTHS_SHORT = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
let activeTab = "current";
let hasScrolledToday = false;

function esc(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function parseISO(iso) {
  const p = iso.split("-").map(Number);
  return new Date(p[0], p[1] - 1, p[2], 12, 0, 0, 0);
}

function addDays(iso, delta) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + delta);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return d.getFullYear() + "-" + m + "-" + day;
}

function formatDayTitle(iso) {
  const d = parseISO(iso);
  return WEEKDAYS_FULL[d.getDay()] + ", " + d.getDate() + " " + MONTHS_SHORT[d.getMonth()];
}

function formatShortDate(iso) {
  const d = parseISO(iso);
  return d.getDate() + " " + MONTHS_SHORT[d.getMonth()];
}

function parseMins(hhmm) {
  const m = String(hhmm || "").match(/^(\\d{1,2}):(\\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function formatRem(mins) {
  if (mins <= 0) return "";
  if (mins < 60) return "ещё " + mins + " мин";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? "ещё " + h + " ч" : "ещё " + h + "ч " + m + "м";
}

function plural(n) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return n + " пара";
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return n + " пары";
  return n + " пар";
}

function getClientTodayAndMins() {
  const now = new Date();
  const realISO = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
  if (realISO === DATA.todayISO) {
    return { iso: realISO, mins: now.getHours() * 60 + now.getMinutes() };
  }
  const initD = new Date(DATA.initialNowMs);
  return { iso: DATA.todayISO, mins: initD.getHours() * 60 + initD.getMinutes() };
}

function render() {
  const tabCurrent = document.getElementById("tab-current");
  const tabNext = document.getElementById("tab-next");
  const metaEl = document.getElementById("week-meta");
  const app = document.getElementById("app");

  const hasNext = Boolean(DATA.nextWeek && DATA.nextWeek.hasTable);
  tabNext.disabled = !hasNext;
  tabCurrent.classList.toggle("active", activeTab === "current");
  tabNext.classList.toggle("active", activeTab === "next");

  const week = activeTab === "next" && hasNext ? DATA.nextWeek : DATA.currentWeek;
  if (!week || !week.hasTable) {
    metaEl.textContent = DATA.isFromCache ? "офлайн" : "";
    app.innerHTML = '<div class="empty-card"><strong>Не удалось загрузить расписание</strong><p>Проверь интернет или открой сайт РГРТУ напрямую.</p></div>' +
      '<a class="origin-btn" href="' + esc(DATA.baseUrl) + '">Открыть оригинал на rasp.rsreu.ru</a>';
    return;
  }

  const endISO = addDays(week.mondayISO, 4);
  const metaParts = [formatShortDate(week.mondayISO) + " — " + formatShortDate(endISO)];
  if (week.weekType) metaParts.push(week.weekType);
  if (DATA.isFromCache && activeTab === "current") metaParts.push("офлайн");
  metaEl.textContent = metaParts.join(" · ");

  const { iso: nowISO, mins: nowMins } = getClientTodayAndMins();
  let html = "";

  for (let c = 0; c <= 5; c++) {
    const iso = addDays(week.mondayISO, c);
    const dow = parseISO(iso).getDay();
    if (DATA.hiddenWeekdays.indexOf(dow) !== -1) continue;

    const lessons = (week.days && week.days[iso]) || [];
    const isToday = iso === nowISO;
    const cardId = isToday ? ' id="today-card"' : "";
    const cardCls = "day-card" + (isToday ? " today" : "");

    html += '<section class="' + cardCls + '"' + cardId + '>';
    html += '<div class="day-head"><div class="day-title">' + esc(formatDayTitle(iso)) + '</div>';
    if (isToday) {
      html += '<span class="day-badge today-pill">Сегодня</span>';
    } else if (lessons.length > 0) {
      html += '<span class="day-badge">' + esc(plural(lessons.length)) + '</span>';
    } else {
      html += '<span class="day-badge">Выходной</span>';
    }
    html += '</div>';

    if (lessons.length === 0) {
      html += '<div class="dayoff-body">';
      if (DATA.dayOffImageDataUri) {
        html += '<img class="dayoff-img" src="' + DATA.dayOffImageDataUri + '" alt="Выходной">';
      }
      html += '<div><div class="dayoff-title">Выходной</div><div class="dayoff-sub">Пар нет</div></div></div>';
    } else {
      html += '<div class="lessons">';
      for (let i = 0; i < lessons.length; i++) {
        const l = lessons[i];
        const startM = parseMins(l.start);
        const endM = parseMins(l.end);
        let status = "upcoming";
        if (isToday && startM !== null) {
          if (endM !== null && nowMins >= endM) status = "past";
          else if (endM !== null && nowMins >= startM && nowMins < endM) status = "current";
          else if (endM === null && nowMins >= startM + 95) status = "past";
        }
        const tClass = (l.typeCode >= 1 && l.typeCode <= 3) ? ("t" + l.typeCode) : "t0";
        const rem = (status === "current" && endM !== null && endM > nowMins) ? formatRem(endM - nowMins) : "";
        const subParts = [l.typeShort, l.classroomDisplay, l.lecturerDisplay].filter(Boolean);

        html += '<div class="lesson ' + status + ' ' + tClass + '">';
        html += '<div class="time-col"><span class="t-start">' + esc(l.start) + '</span>' + (l.end ? '<span class="t-end">' + esc(l.end) + '</span>' : '') + '</div>';
        html += '<div class="bar"></div>';
        html += '<div class="info-col"><div class="subj-row"><span class="subj">' + esc(l.subject) + '</span>' + (rem ? '<span class="rem-badge">' + esc(rem) + '</span>' : '') + '</div>';
        if (subParts.length > 0) {
          html += '<div class="sub">' + esc(subParts.join(" · ")) + '</div>';
        }
        html += '</div></div>';
      }
      html += '</div>';
    }
    html += '</section>';
  }

  html += '<div class="footer-note">Суббота и воскресенье — выходные</div>';
  html += '<a class="origin-btn" href="' + esc(DATA.baseUrl) + '">Открыть оригинал на rasp.rsreu.ru</a>';
  app.innerHTML = html;

  if (!hasScrolledToday) {
    const todayEl = document.getElementById("today-card");
    if (todayEl && typeof todayEl.scrollIntoView === "function") {
      hasScrolledToday = true;
      setTimeout(function() { todayEl.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, 60);
    }
  }
}

document.getElementById("tab-current").addEventListener("click", function() {
  activeTab = "current";
  render();
});
document.getElementById("tab-next").addEventListener("click", function() {
  if (!DATA.nextWeek || !DATA.nextWeek.hasTable) return;
  activeTab = "next";
  render();
});

render();
setInterval(render, 30000);
</script>
</body>
</html>`;
}

async function presentFullWeekView({
  currentWeek,
  nextWeek,
  todayISO,
  now,
  isFromCache,
}) {
  if (config.runsInWidget) return;
  const html = renderFullWeekHtml({
    currentWeek,
    nextWeek,
    todayISO,
    now,
    dayOffImageBase64: DAY_OFF_IMAGE_BASE64,
    isFromCache,
  });
  const wv = new WebView();
  wv.shouldAllowRequest = (req) => {
    if (req && req.url && /^https?:\/\//i.test(req.url)) {
      Safari.open(req.url);
      return false;
    }
    return true;
  };
  await wv.loadHTML(html);
  await wv.present(false);
}

// ============================================================================
// ТОЧКА ВХОДА И ПРЕДПРОСМОТР В ПРИЛОЖЕНИИ
// ============================================================================
function pickPreviewWorkdayISO(weekData, fallbackISO) {
  if (!weekData || !weekData.days) return fallbackISO;
  let bestISO = null;
  let bestCount = 0;
  for (const iso of Object.keys(weekData.days).sort()) {
    const dow = parseISODate(iso).getDay();
    if (CONFIG.hiddenWeekdays.includes(dow)) continue;
    const count = (weekData.days[iso] || []).length;
    if (count > bestCount) {
      bestCount = count;
      bestISO = iso;
    }
  }
  return bestISO || fallbackISO;
}

function isDayOffTarget(targetISO, weekData) {
  const dow = parseISODate(targetISO).getDay();
  if (CONFIG.hiddenWeekdays.includes(dow)) return true;
  if (!weekData || !weekData.days) return false;
  return (weekData.days[targetISO] || []).length === 0;
}

async function main() {
  try {
    let now = new Date();
    const todayISO = formatISO(now);
    let targetISO = CONFIG.debugDate || todayISO;
    let isActualToday = targetISO === todayISO;

    const targetDate = parseISODate(targetISO);
    const mondayISO = getMondayISO(targetDate);
    const shouldCheckNotifs = config.runsInWidget && !CONFIG.debugDate;

    const fetchResult = await fetchWeekSchedule(mondayISO, {
      allowFallback: true,
      checkNotifications: shouldCheckNotifs,
      todayISO,
    });
    const dayOffImage = loadDayOffImage();

    const queryView =
      typeof args !== "undefined" && args && args.queryParameters
        ? args.queryParameters.view
        : null;

    if (!config.runsInWidget && queryView === "week") {
      const baseMonday =
        fetchResult.weekData && fetchResult.weekData.mondayISO
          ? fetchResult.weekData.mondayISO
          : mondayISO;
      const nextResult = await fetchWeekSchedule(addDaysISO(baseMonday, 7), {
        allowFallback: false,
        checkNotifications: false,
      });
      await presentFullWeekView({
        currentWeek: fetchResult.weekData,
        nextWeek: nextResult.weekData,
        todayISO,
        now,
        isFromCache: fetchResult.isFromCache,
      });
      return;
    }

    let forceDayOff = false;

    if (!config.runsInWidget) {
      const alert = new Alert();
      alert.title = `Расписание РГРТУ · гр. ${CONFIG.groupName}`;
      alert.message = "Выбери режим предпросмотра:";
      alert.addAction("Экран всей недели (как по тапу)");
      alert.addAction("Виджет: Сегодня");
      alert.addAction("Виджет: Идёт пара (подложка + таймер)");
      alert.addAction("Виджет: Выходной (зайка + Пн)");
      alert.addCancelAction("Отмена");

      const choice = await alert.presentSheet();
      if (choice === -1) {
        return;
      }
      if (choice === 0) {
        const baseMonday =
          fetchResult.weekData && fetchResult.weekData.mondayISO
            ? fetchResult.weekData.mondayISO
            : mondayISO;
        const nextResult = await fetchWeekSchedule(addDaysISO(baseMonday, 7), {
          allowFallback: false,
          checkNotifications: false,
        });
        await presentFullWeekView({
          currentWeek: fetchResult.weekData,
          nextWeek: nextResult.weekData,
          todayISO,
          now,
          isFromCache: fetchResult.isFromCache,
        });
        return;
      }
      if (choice === 2) {
        targetISO = pickPreviewWorkdayISO(fetchResult.weekData, targetISO);
        const dayLessons =
          fetchResult.weekData &&
          fetchResult.weekData.days &&
          fetchResult.weekData.days[targetISO]
            ? fetchResult.weekData.days[targetISO]
            : [];
        const sample = dayLessons[Math.min(1, Math.max(0, dayLessons.length - 1))];
        if (sample) {
          const endM = parseTimeMinutes(sample.end);
          const startM = parseTimeMinutes(sample.start);
          const simMins =
            endM !== null
              ? Math.max(startM || 0, endM - 35)
              : startM !== null
              ? startM + 60
              : 16 * 60 + 20;
          const d = parseISODate(targetISO);
          now = new Date(
            d.getFullYear(),
            d.getMonth(),
            d.getDate(),
            Math.floor(simMins / 60),
            simMins % 60,
            0,
            0
          );
        }
        isActualToday = true;
      } else if (choice === 3) {
        const baseMonday =
          fetchResult.weekData && fetchResult.weekData.mondayISO
            ? fetchResult.weekData.mondayISO
            : mondayISO;
        targetISO = addDaysISO(baseMonday, 5);
        isActualToday = targetISO === todayISO;
        forceDayOff = true;
      }
    }

    let nextWeekData = null;
    if (
      (forceDayOff || isDayOffTarget(targetISO, fetchResult.weekData)) &&
      !findNextWorkday(fetchResult.weekData, null, targetISO)
    ) {
      const baseMonday =
        fetchResult.weekData && fetchResult.weekData.mondayISO
          ? fetchResult.weekData.mondayISO
          : mondayISO;
      const nextResult = await fetchWeekSchedule(addDaysISO(baseMonday, 7), {
        allowFallback: false,
        checkNotifications: shouldCheckNotifs,
        todayISO,
      });
      nextWeekData = nextResult.weekData;
    }

    const widget = buildWidget({
      targetISO,
      now,
      weekData: fetchResult.weekData,
      nextWeekData,
      isFromCache: fetchResult.isFromCache,
      error: fetchResult.error,
      isActualToday,
      dayOffImage,
      forceDayOff,
    });

    if (config.runsInWidget) {
      Script.setWidget(widget);
    } else {
      await widget.presentMedium();
    }
  } finally {
    Script.complete();
  }
}

// Встроенная картинка выходного дня (JPEG 480x360)
const DAY_OFF_IMAGE_BASE64 = "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAYEBQUFBAYFBQUHBgYHCQ8KCQgICRMNDgsPFhMXFxYTFRUYGyMeGBohGhUVHikfISQlJygnGB0rLismLiMmJyb/2wBDAQYHBwkICRIKChImGRUZJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJib/wAARCAFoAeADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD3q+wiAqACMdqydTujcW4hSMsQckAda27mPfgewqqsMYuyoAwkfP1NfMUvd1N1dSTOVtgplCuBG3qahvEaIuCwKjoQOtat4sE144DLHGvVvWs24ADbUO5B0JFexGd1Y9yk23qZsybQvy5LDgYpgtWRRI6jOc9Ku7QbhMnsTVj7PJcghT8qgk1m2kmzOSsnK5VkMZHzgfSrmm3j2cm9QCo52kcVFPYtFb28+4lnXPNR8hGUfebjFOMlUiUqqnG7J9Q1aW7ZcqBg9hT7a+8gh3JI4GB3rJEUqPhuV9fStCKEyRsikepJrOaXLY58RNOlZHRausdzp8d3HjkDBxWLZRPcPsO1ePvEVp6ZKdRdLSU7YoR91RxSy6U6rPLG21VJwPasFNR91szpYi0LMw5beeSFdjqI0Y5PArsPDlkbe08x3DtJzwOAKxNOKSItr5anAyWI6V0/2mC2sRMSAiL0FYV3KXuo4m/MuEn2/KoznPb8qradqEV8GaMEBeuauErmuGUGnYkFOBjA/KqeppLLbMsSgsfarvUZxTcYUknpVUrxldDTs7nJxWdwHKoikj7zEcCtjSIpIkZpZA2e2Bio0luDdyIISYieuOKlWFpYmQkxqp6ivQqNz0ZXM5aE+o3QhjCooJI9KyLjUWiAwo3n2qzNLEsezcWKjAJrJki3OWJJJ6V00YWjZHq0Irk2JmuZL6ApIcEHgYqtLpwhkRpyNrc8CrUccUYAVcMaZN5jv8zbvarcdbGjmouxq299BFalYQqbRxkVnyPFOfMyDN1JxVWQN07elSRJG0ijkHHOKzVKMdThnCm3zEl1NJJF5Pm7V9hUdnYm5JWBF3qOZGGcVuWunW+0Mybs+tXrW1jtd5RQA5zWFTFJK0UbSxSUeWCMjQYri3ee3nA3KeDjrWx5zJwVB/CmSoFk89Vw3c+orJ1WW5gkLpN+7bkDPIrlhB1pnJGDqyu3qc/4ltnF+8oXEcnPTvWKIWLfd4+ldJqeqRsscFwny9WIHNYzMrFihKjqBXsUrpWZ7GHrNRtLoRHEKMzEADnpXQeHPEVs0P2WVlVkHGRXJyn7UXjC5C9/Wq8MccQ3Km1j3JoqU41I2ZNVfWFvsejRWkNwzXLg75CenTFOtNPtrMMIAEDHJz61laHeXMWjyzzEssYyma5661m6nmLvMwB6KDjFebHDTk2rnmwwkpt66HbXOq2lgQkzjd1wFzWF4m1KxuoothG8cg4xxXLSXcstwrSMXHTJPalvnS6lyBswMAA12UcNGnK56tDCxptSIpBAzkhySe9U777aHjFsqGIDDMBhj9auRW0gIyKuxxKB8wx9a7LJ7noOClqyhaxEWm7HlOeM4qiJWikMYYSZOcgVJrC3Etwv2aQ7FG1gD3pmnbdyxswBByx9qUpWRjPEON7dCO5EVwPmUbh6DpWho+opbL5V2ocD7j7ckfWkWyTWtUlktMQRD7xFb0Pgu1Mgc6hI8ZH3cYNcdXEU7csjgr4mjOPLV3Od8VF2ML/IV27lK9xXMWd1JO0kYO0pzhu9dZ40sI9MlhjgkLRhcYJ6GuOMcYut2Wy3PHaqjLmgnE2pNOkuXY2bV1MsRYfKcFj6V2DWIkRWQgqRkGuZ0jSZr9Q8JAiU4JJ6V31vbpDbpHnO1QM1hiKqurHiZlKE2knqjCXSwwORzVd9Jz1Xj6V1MESqxzioZ4yW2jGPasFUaPGaOTnsnhGFXI+lVNjDqoXHtXWT25K4xmoPsCyAggZraNbuaRrSirGDEGPTBH0qwMqvKrirT2DoxUDFQXNrMv3TyO1X7RM2jiLblO4l281myEtnAHrWsbVpF+bOarSWZDYXrT50zGpW9oVocKgLKM1J8uTtA5p3kEqc9RUIQjcx9fWne5gyVGAUjjH0qZG2jjjjsKqzArGpA60wSt9RijYFJo90hKu7Lu5TAP5VnXe4C5aMFmY4GOwFXm2xszfdBAJqra5ZLmZvuueAfSuFPqetB2kjkbpPnxkgd6bGxkJVeNvWta001rxZZC4CZIHqTVOxhR5zA3yvv2HFd3tYnfOuovQzJS32hdvoce9SwvJGjgMcv8uKva1aLaXcHzHy+RnFVNOjkOooiKXGSwBqXUTVzlliOiLt8sjwx9QsSgY9KrWSK93GJR8hPNdO9vM6bWhUA+tZF1YymZo1AJxnC1MKqacSY1bGm2mw3kgEKqkCDG/H3j7Vn3FkbK8Ki3Jh6A92NbGipNHZqJDk+npVm6GZI2POMiuWNSSlYyk2yhodpLGxl3oIj1Udav6iAtjLjuMD8a5ky30FwWjZlUMenQ1tLeC9jgt/+WhcF+MdKdWDvzXIT6FxLKLyFQKACozgYzULWrecIMAwkZwRxmtLmobg42sOoNZR5imOtoooF2JGFX0HFOkbkEUzeMcmmNzWipvqBI0+xM5wKry30ezC8k8cVFco7IVHTPNUjEQ2D2rrp0o22NLJxNSGZSCAOtUnnkCtGvQnrT41XoDg4phG361caaTFF8ruUnjc9qRWAGSvNW3kIbgVVcndXTFHUqzCIiWfa2AKidlM7KF6USLkZU4NMUY570KLvcUpWVxzHGTjNW7RIZGXAAfPWqZPemxuykEcGpnC5ne6Oie5EablPQ4FSW16JMh85rnzJJIeucChLh43Uqe9YOlBqzNIuNrHTyN8hODjFcRqE7yTt5oOc/KCeldHJdNJaHDEE8cVi3ulz+UZpeE69eazoxUHZjoP3rXM2aAPGXwS3dhTzZXMa7IlSYyfd2HOKel5JbwSQLEpRhjJ61ShuXt5BJCcSDkGuv3j0lHoiaTS9RjQ7bTgj7wNY11B5N3sk+YKBnB710dvrOolmgCLN53C5/hNc7eJIJnEhywPP1pU5N6SCn714y6Fn+2JIIGtgAbdhgrWck9sxcKuAfu5qhcyAuYxmolHoDxWySNWopWRdnWSOQhl4IyCO1NRTtJY59K2dI0yfUomkLFIox94itC1tLJo12xGSZSR5ZH3qxlXjHY5pYxQXKzkYbubzWQE8DgntVmGZ52IJJ29Md66218P+ZqaSEI2wb3THyg/3a6mCysPLDpaRLnttHBrlnjLPRHPHGuLvLU8o1GCe3t1maJlSRuGI71hSyOzj1IwMV634wtRd6e8GFhhh+feR1PoK8j1K3lt5Q3PGOnat6VX2kb9TvpYlVI7aj9O+2ifyrJpFdjgha9O0/7RHYxfaBiUL82K8z0y+lsb+OeFyGB+b3FeiaV4gtdVmeDYEfqoPUjvXHioybvY4cfTlLVLQfqlpb6pZyW04B3j7+OQfWvPLnwvqdnKcxedGThXTnI969UFvGSCp5NPFqW4zzXPSrSgrI86jialFWjsYngvSXs9Pf7SMSSnOPQVoT20wciM5FaccTJwRk96V1KDIFS5Xd2zmqN1JczMkRShTuB4pPmA6c1otLxggHNVyULcgYo5zFxKLyEKQRmqrPJuDKDWs8MbLx1FV9mzgrla0TuRysq7WfBbrUNzCc5AyK0jtABHINMl2g9Mg0k2hOJitA45HSo/JyckDI9q2FXLHAyKbNCAQQMA1alcjlMN7bBJx1qu1uvlthR+VbMi4BFVsR78OPlNaqTAzhDC0G1hgis9rTLsF6V0l7BCIl8ojdWf9nbOQa1UmGp6V5xPyOMjFU7658q0aFOC5OcdhWoyAt07CqaWscsnmNzgkYrlhJJXZ6lOShK7MKPVjZweTAu5i2ST0x6U3TZS98bqQYOdzGt64tLYKsSwJvkbk46CppILWOLHlLhRngdabnfpuZyvKTbMbVnS7iRsAqkg5PpTcGx1iKYgbOB+BpMrqAliT9zs5zjrSPMLwwxsMPGuwk+oraNKT9CL2NnWJp4oUeEZ5yT7VY0/bLAJ9mGbuay7K88+AW8rDK/Kx9Kk3zSMqWs4CBcColT5fdKi7mlgxMZP4e4qr9ujuLjykByh6+tWXhlGmtG0g8wjrWbYiKGM7mDTMRkjtShBNeY3dM07RUMTKygnccimJHGl8uFwFUn86Lc5Vxn5txNRJJvuWOei4qo027juaNxOkaBqrTzKyBh0NQzEuvriliwY9p4HatoUUgvceHJQH2pDKcYB5xnmoy2AQBjFQyNwCD0roVMCw02QRUGcsahZycnNJvw2a1UUtik7FiM4akdvnwTULSA8g1E0mTzT5QuSuwzmo2xnOaglfnOab5vy0WGmSOaZkCoXlqJ5eKAuyyHGaQstUw9Bl9OCKLBdl+FwG5PHcVOzpI+1AMd8DpWV52WwBmrkDYXLH3PPSspRHdmlZou9WfkDoP61Y1KVWtmBJwRxWek2MBeAR0qeRZJoCTxjkZrn5Peuyqb94wJ4/lJ7jtVBVk80xtFhfXFbojJyTjirEUCMMFfmAzXZbQ9Cc7Lcx7CQ2t7EwUOc9DVbXYPNvWaHADdcetdFFpsTSpK7jv0rOu4D9oKIMnkVnGK5rk0ayUrs5M6e0027HC9TTEtJHfCgYJwM9661bMbGRRnnBPqafa6ahkB+646nHatWtBVMR2JdKjeLTVtLYckZeQjitLSYkhR2ZB5meWPU1NFiKPaAMVWvA7ruU4J4OK43QbVjzZNt3ZqwNGF4AGeT9aglvYLOUmZ1WNzwfQ1VhldIBvwzdBVPVoxcwqNg39R7VlHCNvUESXiLrrPDuxax55X+Jq4XxVpDWk0UCbnyvJPc109pDNaLiGUqT154NT6gsV6q/aGHmKMcVvToSg/I66NX2UrnlNxE9qu4oX9SO1S6dNKbuK5hzC6EEe5r0M6XZ+VsCLt71RbSLVCzRgKSMZrpdO+50LFq95FrQfELXV4lrexqC5wrrxz7110lqeqnkVx+ladZw3sc8z8KQQPWu3t54puVIrx8TScJXitDgxDpyleCKOy4DdKlVjtxItXwncc0qKjHY461x3MFuZM6REjAxiq8iwgZJroZdMQruBrPuLCN1I6Ypp2FKL3MoLjJByKY2NpBq02nvtIjbmqktvPHkOhI9a3TRi7kYCbcUqiOQlG4OKZjBNBAPI7UWuIUwhRuHWoZC+08bh6VYdtyDB5qLeVbkfhVKOhXKUHQE4PFV3i5wa0pgjNuFVZ1yxIFaJmMomfMrjoKgidvmyDxmtAnqCOlQ5jAJxzzWiehNtT0cuuSfaqiuVhDAZ5NW5YgFJHp/SqbMUtEVeWfgfjXPTWh6M07i2UqTyPMzAMPlVasyRxuNzdBWTe2zWwWaLon3veq1zqjyqYYwVyBzVqF3dEbaMesZPnXCR4RmyPpWXcw3FvMtwQwVzjI9a6mzhKWKxswc7ao6yBc2EKowBEoU47Vt7aVuUTh1KJsJLWSKQsB53DnspNWJIpLcMyt8qDsKddXIjsZLOVd06cZ/kabp13PPC0exSyDBz3qoqW7G4tK5SfU553AEhC96fasQ/Wq8tpMl7tePbvORjpV5IDE+08mt6aTJjJ9S5DclUKKMk96SFSCcHn1psaBc+tTAHGRXTGmkVceGIp2fWmgDHvS1XKAoxioJvlHXinSOBxVeVxVdBojZ/emeZzzUcjZNQM9SUWDLz1qNpfeqjSYNRtJ6mgCy8me9NMoAqoZKaX680hlh5RUTSVA0majZz0zQBZ83imNNjOKrGTjmoy3OaALyTAHOetTLcMzDkY9Kyy4qxbtzuJGKAOgsgZMNnOepPSrjuQDlz6ECsJdQ2LsU7R3xUi3pJ6jHvUKOo07GtEAz8Ddn8KnGE3cgZHasuO5dvut+VWIskhmdc+/NbJCcy3GxxwBx7U5oFcmTozCo4zx9/Ofapc4XufrTURcwJCigKozTljWPnqxpqsFHYfjTGl9+adhOVyR3HQdqgkZgFYkAE/lUbygA4qtLcAKMno3I9qdhFppFEqjcSrd6gmcBV3HBywNU5ZiVwuflY4PtTZrgOUAGcHJOOtAF0ylm8pcAeXn8aijbbApB5Ljn1qsbwg5+Uc+nOKrvd7U2gD724UAXJZVEs5J+6M9OlUpJUeVAOcr83GM1UluzuduDv6j1qB70iTeQDgYABxik2CRPLIUiaUkqQflUHpzTob+6heMRtktztPasuS53oEYnJfcxPpTmmO+SWMhsLhMGoaT0YNHV2fimTKrOoAzjdiuitNQt7lQySD3ya8plclobZScgbm5qeOeSJpJVlMKL90CuOphIS2EeuidyuA+R7VBLvIOOpridH8TmFUW7JAYcMa6i31yxnhMkb5AHSvOnhqkHoh+pYQSKp+b5qVCXUrKAcVVsNRS/EhRcFDjFTyvs/H0rGUXckrz2kRUkCqb2gI+Qnmr7FwvIODTCwC9KFdEtIyprd04GT71DKrqmWB4rXcLIM4qG4gODgZGOlaKoQ4mMJEx6fhQcMOKsvad8YoNlIF3AcVoppi5WZs6lSMiozGGXKjmr8iHBDDpTIkXJzwMd60i0yXE7eYjyHx2X+lVYV8ySL+7EgP4mnTSxG2JEq4K+tVNOmZ0KR8uT37VEU1A7W9SbUHBjMW3ezfwisr+znmZmeZE3fwr/Kti5tP9ElCy7ZGH3z1rmdPsryW8DKzbVPXPWnFpIiSdy8sVxFeCJp3EYXj3ontJba3EhkLK0obB7c1sCzJkEsjZIGMdqpayhW1ZsnaCDilzXBqyGeIbJn23cR6ABselCW4sooriNt2f9YR3q8syy28algS64xUFqu1ZLOXkL90nuKuPM9AcnawX7LKLdkYEg5yPSo2kjZuBlj1quqSQztHncqnA+lWIY+cla9CjSsQmPVcjIp4yBk08LxkUHpXWlYojJ69qYXGOeTSvxUDnqakBZH4NVpGPeh5D6VA7ZGc0ikMd6ru9LI3vUDtUsY1296geSiRuagLHOKQyQvwcmozLnio3amg4yaQEpcDtzTC/HTFRluM5qMtnFMCRnGcU3dwcVHnLc0hIFAEgbmn+YenFVsmkzigC4shz1xU8Uyr1+b8azC1SJJjvigDdiuGIG1SPersEzMRknA65Fc1HOwI+arMdy/TcSKq5NjqIrkAfKf0pTOWP3iawI7lu5/Kp0uPTP51aYjXMvYGmNNx1qgJj2BNNMhz/APXp3EWXkHPNVpHyeTnFRu46mq8khpXHYkllPaoGl9Said/eoXcdqVxpWJWmx3qB5ie9ROaiY4pDuOeQ1XdyaGY+nWomJoFcRmz3qJiQcqcfSnkmmkUJCuEc0iOz8MxGMmpVbzQkW4nJ3OT3qE/Skx7frTC5c8yMM833ggwD2+gqG0uJhLiJjuPO0HAqFnJQR/wA5xViKMrCBDgs5+Z/7tG5Jt6RrzW0jK3HZsdRXYWOo290gIYnNeaFEbhfkji6uOpNWNO1E27hiP54NctXDxkB6sGjkjwCCaqyAKTxxWNo+tQzYDMAa6CORGO4YZT0ryZ03DRk77lEzBGwRwamgmQnHb3qS4iicenpUCQKHGDWTsF7E8iQMRggeoo2RhGjBFQ3ERKnB5qqFuAuVbJpJJj5iaWGInlR+FRy6ejD5OeKrmWRGO8HBqzb3ODuB7HrTtJbBdMw4tO1ITBQrsFwTzxW3a3bQECOJndP9YoFb08scO3eyru9fpXPJqFtFrknluGjk++R0zXXGcprY0cYxe5tQlb1FeU4H9wdqtx+VEwwgUe1MzHtBQKMjrUTQNMeZSB7VkrN+8Xe2xPLPGzY6Vma4VfTpgCOBmluNMlOfLuSKy545YIJorhiQVOG9a1jCD2ZnOUrD7YrbeTNnomW56CnT3onlWW3UhBwX7GsqKB7oQjzmKY+cegralgQwrAo2R9vrXRCyZndtEsaDcCfmPr61aVAe1Z1k5GYwOQeua0owcc16UNVcBSMDpUTDFT896icYNWWVZKrOTVmbH41UlJqBogkNV5DUrt61WkPPBqWUQyMKhJzuFK55NRM/HHFSBEx+bFRNw5p5bc5NQtneTSGNJ5JPSo9xOaVz2FRAkA0wFdugHak5203+LJoY54pAAIwfSmkg4OKM8YzTST2oAXOaaetFH40wFzxQCR2pm49hQCSRkVSAkU881PG49TVenA46UkIvpIvoKnSVfT8qzFb1qVWqgNMT8YyaDL7/pVEScUpkOKYrFl5M+pqF5PWoXk4681Ez8UrjsSu5PSomb1NMLZphYUAOLflUTt7UrN7UxmGOBQSNJzUbLzT6YxpkiY60nOe1IetGPWgBGOKb15p+wetG33oAjIp0btGcr0PUetOxx2pm0egpgWGAmdYkIWNBlsetOeNZF5kCQp0C/41TK49fwqxhrnCD93ElK4wtpfKkU/MPTtkV3egXiyxiMSndjo1cJI8bAQxIX2/datDSb5oJQrqcg1z1qXOtCbHpLq7IvtUTljhlHI61UtNVV4AGPUVJHfRbCWIDA+vWuD6rUfQTcUOmEmNw/GmoJNoYH61HLfpnCgmonvmxtQAc1awE29SHKPQnuR5ygYww6VSMfkyFic8dKiluSWAyfXIqCSdmHDZOOc16FLBRi/eMnMf4l1IXywpCSCvJwapaVaErJK5wF6D1NVZACTJjhQORTY9SAPlmJiMYAHeuXkUdEdFRx53Y7PT7zEQic8r0JPUVowzgkc1wMV/cAgonCnoa1rPUpMCSdgi9BisJ0exKnqdj5gqhrLRxWMjOu4Y71nxakjyBFfJNQ+ILh5bQQp8xNTCk+ZFuasVdLunSwkEMIK7jkk1PbXsrxhGXNYdqku4wtJsTqQD1rotOt1wpKlQeld9Onrdmady5ZQlsOVI9a1FAC8ikiQYGBgU5sj3Fdi0NEMIqGQYPtUrH0qvIxpMorT1VlPWrMp5qrKagZTmPeqzHmrMvPSqknWoYyvKcGoXPFSynvVWQ56UihhNRs3NBbHWoSw5oARmy1MYjGM01m5IzQOPr7UgFBwMdSaQ8fWkyfSjJzk4oAafpSGlY9agcnJwOKAJWk545pvJ5IxVdnfPC8U4O5FA7E4OBxSgmq26QH7tAmYGmgLS04VWVyamDetMlEmeaeCRUa07PvRcRIH5oZ8VGc0maBjmY4pC3FNJGOTSHkUBcUkZpjHk88UjCkNMVxcjHXNJkZ4pp9hTcjvxQIec5ppA/GkLDOOtN3kduKYDjTQfalDAnHSg+uaLhYUHiimEkdKbkjOM0CHMccYpDxRnIyaCfagBCc800k8jkA9ad29Kaw4oAtRH5cW42r/FKwqOaRS4aPLFRy/Y1HB80gidjsPO31q1vKYaTEMY6J3amtRFyxvJGjAZ/wBavpKGGS/zVzKnaeMjngVq2BdiDg49hWkNDmqRNiO4dScc4qX7XNnDRfKe9VUyUbauKd5rkjg46Z9K2sYJsmeU7QQR9TUfmKMgtnjioJSTwWxil2qSBnLfzq0NIiYbkklRWUYGEI61VsbxI7jzJEDMePpUtxdXt04XAXOF2gYqCPT5WZ8LuMZ+cDtXi37nTZvY05LuLzFKJt3dc062gkO+OX/VE8VTm0+5hRJnGVPRhyK0Jtv2KKW3kJkAw496pNWKcWiK5dbe9SODco7mia6YMQkhcng5qtcTySbS6jd03YpkcjxoxUKSf4qpW6GTbLdipa7UStx6V2tjEmBlia5LR4WM6MQHZjzzXeWceIxlQPWummrq5pEfHgDg0OR3FDqO3HtUZ3VoajXIxVaQgZqaRj0qrKwpMZBIetVZCeamlJFVnYc5xUsCtKec549KquRz1qeU4OarucjpioKK8xxVR2wTU0uRxVSQ5zUjI3Y9Sars/XnmpHJzUDnPakMAe9KW4qLcfamFj1oAn3HAoLEjFV99AlFAmTMcCm/MeTjFQvIMgZ61NE424Jo3GOA47UjRg8gYqTaOtByo65FOwXIR1waY6Z4qdgCcimscYzTGQqMdRwKnUAjg80gHfFPCKeQcE+lIQc0hJFOww460fUUAG8Gk3DOBQetMPBoJY4k00kjvSUHFMQEk96TcT0NFLtyMigBpPsaTj60hBHfIpuSOgp3C4/ikKjtTTIe4o3+9Fxi7SOhpMnuOaNw9aUFuxoATOe2KQ0HOeR+VG4j2+tMkSl5oG7HSgH3oAXJzzSnBFJSgGmSMK81PEg8vzBGZZM45PSo2weKai5fbv2A9TVWFcWWUyRAk5kznAH3RV7TbkqQpGQeOKqo9vC3BLHoT2xUljKEYhT0Py5FHUiextzShSDggdKFnUkqBzUUz74N/Rh1zUDKwnV0bO772K6LnMS+bHMW25JU4p+BgKTiQdMVBBC0bM3O1ugqQyJG4AOCoPWmMuQ/ubxXkX93/AH8deOK3NJht1DTrhmlGHz3qzGLW6tgVVTGy847Vzd9uguGt7Sdtp9O1eLFcx6DSgaV+jQAxkFrVmzj0rFLTwzy28LjYwyfQCttbpJbEx3T7VAAyK5pp1t2ZVG7cc5Nb0odzGpZkrQu3DSZ+lI1rIwAU7QO9VhqcjHbFGMmomuL2aQRbjz1UV08sTJI6fw/ZySXKnzcxp/d713qLsjGRjiua8G6XKlsssqNGM5AYcmurkAC4rZRUUaxKzEE5qNsetObg1Exx0qWWQSNzzVWU1ZkJ5qnL1qQK0pOetVJcj3qzKaqyZz1qRlaRx0qpK5U+1WJupyeKqTEY5PHasmUQysTkiqjknIz0qW4cKflIqtKcruBwe4oKInYnOeMVBKwUdafI2c9qqzMADmkAx5cZJP61mXesWsLbXlGfQGuW8YeIDbs0EUrLt67e9cDPrEsxYGfg9itaKLsB6yPENp5gG9trdD1q/HqcLLlZAw9a8ThuLvZIEnLIvzDnoa7Xw3dmeFYmxubBBFElYpK56JGfNVWz1q4sZCjFVrGP92oA6DFaMa8AGoENGdmR27UuT065p+0btuetMxlSM8imIYGwOetB5GKaTnNCMPrTAVDgkGnqcHFNYcgilIyM1LAkBpcD1pisRT8ZGaQhpqNjg1MOOe1I2D1qkLcgyOxFFLIneosEcg0BYkFNY4PUimrmgk9xmgVhSc9cUhpDnsKbnFArCsKbTi2RzSYzQMQ8UmeetKflNIaYhSxHejfngmm0hx/EvHrRcCQEY4NLUewdjmlU44zQBIG49qduzTCeKTP5+tNMTQ5mwc4phORRk+tNOfWqJLcXlkDy4yG9WXIFBVknDSMGLegxUUKzyx4EoVAcdac0SxxFldXcEEkelO4mtDRkYvC2WKr1waZbtKI/MZSWPBqulyzKIxgg8cinyu0YTkkHjHpWiZytWLazsFwAWGcAntSMfmJwC3fNV43fuwAyQBSzE7hEuFLDqe/FWBrR6kI5nSLckUg59jVCW/js5ZGdi2TgN7d6opdEQ4/jYVVeNLidBM5VM8n0ri9mlr0N+Ztl+915LiUC3gKx9D71FJ5c6FoyQcdKs6to1vZaetza3HmA/kayIJJgmY1Jz7U42ewSumT28vkk7lx7083cn2iN49ygenU1QmM275wRTxJ86NnIHvWsV3J5j2PwrPcTWKNKWAx3rZlJxzXMeBrqW8gK87EGMgcZrproMoxjitnsbRKjv81ITkVVkf8AeYPFWFB2etZlsgl/EVTkPJq5N0OapSmkIqy9aqS9atSHJyKqSMCcZFSxorS1Tl6nPSrMxANVZCBknFZMorOqdaqsyjcelWy2RmqU6HmgpFWV+M461QvZCtvIV6hSauyjanJFUbjDIynuMUIa3PENflkmv5xIckjvWFM8hSON2G2IEIPTNdl4s0uRLxpYlJYdQO4rljEJDt8tmf8Augc10xa5RWvIrWTOLgshI+U5xXong5VZoZWTbJt6Dp9faue0TQZ5ZkkkjKJnOzufrXeWVotqqKi45FYzd9jVR5UdzYnMYI9KtJxmqemkFcegrR8sgHFQjK+o1cMpbBqKQ8EjrU6LhfpUE+MfWqGVkO7P1p61AmfMOf5VNGwbPHSmVJDweOtAPamvgDrQuMdagkkFPBIqEHDVIDkUEDwaQ4x703pRx2piYhwetMcH0pxNMOAOpoEJ2prHninNjA6VGxweRSKEOetHUUFs9abnHSgQGm5ZadnNIR60AG4Hk0vemnpijpTAUlSfSjAzxz+NMp3TtmgVhR7UvWmggn0/ClJIIweKBCngdaYW96C2eKQ0wHhvWlOGHFR9804H2qkAxsjqaUdOtOYBuTxio+namIuWeWYLjvV+TMiJEmCf51lW7gNk5xWhHII8IiZZjwT2q4nPNakDeavLLgL0x1Jp6CaVo5t2xB8rZ6jipbqPZFiRyHc4H1pikeW0JbJReR71otSEjJ8uQsDCWkj4w39K0oLFngLMTkDkYrRSOGGDeSuxOf0qs+r2hjX94E9RnFZ2PZWEpR+OWpVa4EcYhZXdV/hY4xVJtUWLO+NVA6cVU17WUjmxCPlA+Y+tYkmpRXGPMGM0krHmVEoyaR0La7HJE77VO3261UTVPMKCONWJ9Vqja2TPuMCM6MOeOPzrSsNKlMsah41JOAAdx/SmncyW5638MY7g6c074SPdhUXpXW3bYBzVXwvp39laHb2zZ343Nn1NS3rgkjOPWtJHVEyJWPnbs9avQ8pVIRlmLfeHYVfgDBRxis0ipMgnBBOcVQmAx6VqXGcdKzZcE+9JiKLnrVOZcHNXJmxVCWTH3ufpWbYypck1SkY8jrVq5w44NUnYAc59jUDQoACn2FV5Dx8wzQZPlxnnvUDPg4oLK8oyDis65B5zWnMBjNUptp70kNM5bVLMXC4ZduDnPc1WstEi3l5YlB+nWusCJnOykMY6BaZXMZsNnFEgCKFoeHByFzir7IQeR09KikA9aQXLumM2/p0Fbyt8nvWLo6ghj+FbRXgAfjVIljWPp3FVJTwT1xVk5CEntxVSYgZVuNwwKBpFaI5ZjUg+XNRJlScdxUhxjNMpgW3A0q/dqBG/fEZ4Oakt2x8jdqknYkB3celSDgYqI8Pmn5pEDwTTWyDSg0OM1SJGbjnmkLUh68jmm0CFJx0wfamtyKM8c0jZHSgEMxg0tFNNLQodxTc44NICKQnPWmApOaQnB56U09aT+dAiTg80mc9ajDHoRxTgfSgB/ak6UZ9aSgkDQOaT6UZI6imOxIuDSYwScUgYfQ0u8HgmqQmKGHpTHI9DQeOlMbpzTIHowBHrV9ZoSwcHdJn5QPWsoONwJq5b3EMfHHPU46VSM5otGZpJVyoZt2V5zUKeal3dRjgFdxc8/hVeG4gEpUNsQHOc8mprP5btnJLbgSd3pVpkJGbd6jLcWoRT5YxyAOtc7JLJ5oMsp8vPTsKrRz3EkQySCaLZ5WmECIJZmPGeQtCSkVKbqO7Ok2RXdmGESBe7PxWSsECTEW8Xmv2Z+n4CrHkTQvHHPNw4y3ooqeWJBGUt+EP8WeWpXaM2SQTMiYmmM3+wvCiuz+H8UV5rcCuAdnzBFHHHeuBg3M6xIpJHHAr2z4WaOlnpz3ssISWQ4BPUCtIq25cNWdzKcL04FYGp3W1ig6mti5kwhJOBXLX91Ek7ljn37VE2bxGJeXbSqkarjqc1uWrsyguOa5S016xE5RnCsTgbe9dPZ3cEqDDg0JA3cmuFBWse5JUmteZgR8prGvG5IOamQ0VJSGXPesy4cqSO1X3Ixxjisy8dcHBGazZRUlJJOOPaq7gnjqKPPw204IPekcfLuXNZ3GkQMAHbPNQPjPtVvaTk4waryLkcikVchY9RtJ96hdATjFWFXFKVJ7igdykYgKYy46VcZW67ahdc+1AFVg2OoqtKevGKuMMcVBNHkHigtM0NETMW7jJrZxWdoMeLXkHrWpjjOOpxVIllV/lABPBqhdjcwK9FPerd87ZyowO9QyKCnqetMcStGMoT6UjcZH40+3PJBHcimyjGSPWpHfUqoT5mfepJQUl3DoaYBzz61NwyAn6GgGiRCGUGnHr0qBMocdhUwYGkZC55pwYEUwnHSm59qaEx7iojxTsgdTxUbnJobEkGe1Ic4NFB6dPwpDI9xDd8UpOaRwOM1Ep2nHamUSHhvY0ZHNLwRUZpiF/lTWHOR1ozRnHegkTnrSg+hpCaaDQMlzkUA4qMN2p27tQA7v1yKXIPUU37tIT6VQDuc8UvBHzCoCzA9M0omcGmiCTGDkE0hJ+tN3lvSk3H0pisMc4+tClTGfk3H0zTZec+tVnkZCFzgd6pEssxiJSvmwcdc5q1HfJ5wugCqqcZPQiqSXMYVgzK3GBnpUdzdIkCqeU9AODTJVjnhMpXbgBsdRT9MnS3leVT8+MAEVQt8MBk9uanUKrb1BwB+tUlY572Nm7u1uQkZGCB82O9XtMCSP5JYBQM8mudjjcjOf8A61aGl21xJISOXB4yeAPU0wWp2en20EGGCBc+g5Net+GZl/siNQMEDkDtXiVtZ3VuRM9y0kp6Keg9667QvES6RGsdzMCJD0J5PvVcxcHbc9E1acLakZwTXk3ijXt0strbEuysB8vf1rW8X+LEkswlnliw+ZgfuivOZr9ol226Zkk6sBkmsrps0c+iLnzo/myy+W2e5xXV+GbxVKSF5nXpuLYX/wCvXD26Qxhri+k3FPvAnIU+hPc+wre0G+Es6tBbkgnCs4yfwHQVdiYs9gsJfNtwQu0Y9ahvowc8VDoc8kkQ8whVA6Crl6oZSR0qWjZM5q4k2HFZl2TIDgc+1aeqYjGduSevtWJLIVbB+63QismaIpNlHAYZHrVuASONzD5F9apTkM3yHheSPSr1nMJbfju2MVNi2yO43AeYgwPWoC7PDuC4Yj171qSxBrdV7CqTxHMiqCNtKwjNguGY4kXBqx2yKbJFl2GBnqKaGZB8wyO9ILjxgk01kB5wc1IpDD1pSARlfyoBMpOmTVd1IyD0NaLDdkd6rugYYHWlZl3NTSU22g6ZPSrbn7gxjJpdPVVgA7AYzUdy+zHfB4qySvPGGRvc1VPB/DFaK/vA2fyqhICHIoKRWXiUY7mm3OFBPvTzkS49DTbkfI2eaTKWrKp+/UiDKMp7VGgyT71JC3PXBpDkJnAB9acpwenFI3daarc0GLJiaCMc03NKelBIwtkU3tSuMdKQUDQjcc0FuKSTOM0gxigYmcnBpjjmnMcfWmbs9aaAVWNBpp9qazdhQLccWAOKbnJxTC1N3+nagB27acGndai3560BsGgZIM5pwqPNGaBXJd1J16Got4pdw6d6YXHNnPNNJwaCaQsMc0CDNLuqMkfWmPIB7UwJGdcc1VmMZOCxx6U15Qc84qjczLgjPOOtWmZMfI0LBlGSpYZFIkqNvGNkajIB9azfPkQtgDb3PvUXntJGpcj5h2p3JIn3RHaQBnjbUyu54GAKY19HI/lyRhkwBnvmrMVrGYllimLjugGSK0v3Oaw6J8Dc5yq9vWrum3U8M7TIy/NwFPQn/wCtVDymaVYlOd2CK6PQvDdxqEp3KFAwU3gjgdxT6FJD4r+di/nXIVgOcCo5Lq0jfdgytGMEtz+NdJpHg2Y3nm3bKIiDuB7+1dCnhHSFikV4jmRcFh2FJIrQ4O1FxqIH2S3aQE4bAqV/D97IYkjTyZWPAI+76n616bpljY6dAttZRLGM5J/vGryR2yTeawUuBzRyoR5bJ4M1GREVR8gHCE9PUn3Ndl4Y0FtOhKsigkYU10MksJPlqmSPWmxynYcHBHTNUNEluq26+Wv3s81b3hlwRn2rPa42EO33j0B60rXiRoZWOM1EjWLKupQKc5rmr+Jl/wBXxiuknuklUluMjP0rHutjthWHPFQ0Xc5m6MgXKph2PJJrU0jS54V86ScsSMY7YqdrESNz0z0rUsdqp5DZ+Xp7ipsUpEc8eI1PUA88VV8rDs2DgjFa065XC8k8VVICqAcA80NFXMOdQsvTkdaYyBlIq5dIGlJU8VUztkZG5zyDUMRUGYiV6VOjbhkn8RT5Ygygjn3quuUII6Ht6UhjpMg7scdxTJFwQydDU5AYbutRoBnZ27GmO5s6cm6zB70ydQWwcdKsaKp+xtkdDiopR0PcGmVErA7WB7NVeb/Wn1NWHBYOR2aqlw/yBx1FJjK1zkSe4FNk+aLPU5pzsJAG7jrSEfuevepLRUB2446UKQGYZ5pzZ3Dv6mkwA4bHJoLewIwYkHrTD1xTVylwfQ0+QfNTMam45GHcU7dxmoskCmlvwoMiRjmmZxQT3prc0ikPLdjzTAcH2pivztNKWHemASHjmo9w+hpWYdzkVC5wc54oAkZsUxmppfIPrURk5IJoBku4EVCxI5H40butRM+KQiUP70/OR1qsGz0Oaej5poCbcaXdkYzUJcd6Nw9aAJQcd6MnNR76UMGHFAh4Y5pGc47U0kgdKYWwKBjjIM4zUEpDDpn3pkzkjggEVmTX3lNhjg0CZLcFkzgnFZd1dhRsdTyeoqzLdrKu8HOffpWbqJITcxOSR82KdzNsJLgKpZWJz2p8siSqgQMOMZAqlE/mygrHtA6k96UTzIzCMAdwKpMg6HRPDt7qDlEiKYxksOhrqtO8GQRXMSSTzNKOGRRw3vXo9rBb2yEpGAW9uvFSK8CnOwFz1NddjJtIwpvCtgrwyqnzxgDA7it0wxqYjCihkXaOOg9Ke0yOVwh479qjkk/d+YQFHXjpRZCuTxxzSqXOFI6ilDbvMQNjHI3fypok/dgly+RlT0zUTGF3DuzI3V+eDSYFlguPLBG88g+lMcRYjQuQ46sO9UVumeY7FEoR84HXFWBIu/LHvkA9qm4F2NgQS4+YDII71UlLMWWIFlPI29VNJLdKQTj7vTFVoLmIHau4KMjOe9FwLN2Wdk29QuNxPeqd75mEXncfvc07O4Z3+Y452g8U0bnYNgCRhjBqGNMy9WMyuqK+Ao4GfvVmXDzQkuZ+SflHfNbMloDc77n5nXhFHINVpLOJ5g7ctyQP7ppGikyawmaSJGznJq8rHeGHWqVmERGB+Xb39acLhsBlGc+npQWmbsTLJHjjNU7iMhiRyOlRWlxtYc9avyjepIosVcxpFAbnkZqncxbs9cr0NalxHh/Y9aqyRne3s1ZtFXM+KT5Sp6jnHrTJIwQQB15HsalmiZTuGMimqS2COtSK5XRtoBNOk6B1/OlljwSe2c/UVCGKHGeDQVc6LQ3VomQHJxmo7of6QF/vZH4iofD0o+0NGMYIxVq6T5w5/geqZcWVnG1mGOCKy7g4LD1Nat4QH46Gsm4OAcdjUsuJXiPJXsae3MRFRHKnIp5OY8VIyLouSM03du4AGR0FS9wPWoGOxj/OgpCKMkexpshPmEGpIgS315qtcE+cx96ZnN3ZK33ahB4oD8EE9elRbyDjNMzRMT8p5xSB/l55qIuSDUfmEHJPXtQUTyHIBHBqLfjhqaX4qMuM4YjFK4Epfrmoy9RMxB5NRvJjoaVxExcYqvK+Dmo2kP0qF5exoESmXjg0zz8nk5qpI23vkGoml2kEHjvQBobyrZBqVZM9azDP8uM/Q0i3II+8aANRn7g00SHPtVEXSjGTxnBp6ygNg8g/pSGaAY45pUbPSoBJlchhSbxncv40DLm4kcmopW+XjrTPMAFQTS7enFJsaQx2bvVC/jjkjO4gY71bdw645z61n3B4JXr71KeopGKytHNtWUle5pjSvISm9eemakuCWfLkIR6VXIUYZUAPY5rQ53uWWZoIlBGR7VYV4/lCt8306VSRjKCzZJ7AVLp5k8xumT14qiD6Xt8lXLsGHYH6VJHhB5kiqeOPeqMkq20nl7y5wOB3quLxnuhEG2hh0btXa2YmtGwkfy/uqw6jsKiURRwPFKS3UAD0qlOJIQN0xJyNuzn8KfLIyQB43xKw6N6fSpYDrK5WXdCWK7Vwme1Kq4zuXcp6nGaq6dDE7yzOfnC8EcGtCDMULEk5A70rgRmE+Zm0UB8c5709o7e8WFmyki/ewf50qTNGymWTYzfdFVI0UXczozMzAYUmlcZdYFXMYC4Kbfm71mPYEyEhiwDfPz/Kp7hpJZokRDleTk9abd3flWzsq4O3nHrUBYaJY7WfylVhuxtbrk04XMcUfms5bjJB4I9qyVvrloEk8piWYKG29DV026xylZHDZXJz60x2HXV2CFlRMZ/TNROZI0wWDO4yvfNNV0eVET5hIdpB6UXC51CGLBdQCCR2FIZUmuHWONAD8/ykH1NOkEtrgMwCHg+1X5I1liIZf9X0PvWNdvJcXHl9j39RSbKTLFtchHJUlwTjPpWra3pkfyx94dRnpWAEkEb7Vxmug0e08qA3E6AMQMZpcyNlFl1lDIuR1qs8ZLZI61P5qlCc9KBjaPpTG1Yz7iHqMd6oPGQSPStidRnBPWqM4w2aloRUxlCp7DIJqrImRg1dIw2ex9aglUkYHbvU2HsR6bOYLyNs/wAQzXUXiDeWHRsGuQcYbPTFdPZTC60uM5+dBhqaKTM+74BLE7lP6VnXIxnuGFaeogFTIB9az58leR0NSzZMpsMnpUka/udo7dKbx5uPWnQMAuDSQ2xjjOMnkVDOmT+hqdvvMD+VMzztb6ZpDTCJcAk9h1FUJm3EnNX7hvKtJGzjisJpcHk9aZg9waXAwOaBNu+vaqTycsM9KiEpU85xQI0vOBGehHUUx3B6fjVIucZB5FQ/aMPgmlcZpCXcMVFIT1zVNZsscHp2p7zDbnP60ASNKQuCelVpJyOT/OopLqPGCwBHr0qhLdLkjIyO2aBXNMy+Yhx1FVjMTxnkVmveeUdyv8p6ioTqCSdGwwpBc0nmyM1VefaxB6Hpmsu4vcMVyQexNVZr0suO49elVYls2ZrrapbPFQG+AXduGc4I9qxmujyrZU/zqOZmxhOc9cUCubVxqC/Z9yMTz61a0+/MiLnkGuRkaba20Ep1Psafo980NyFdv3bcc9jSl5GyVzu5blo0yDg/nVu3k3pkd652e+gaEkOG9gak07UIlQh5MexNZ8xdjaursRgDuKptemXqMVSuLsOxwdw9aj3BkJzg+9Zt3KS0NKO4OcZqC8n2qSCARWVLcNG+ASR65qG6klZQ4OR3Bqox6mU5D5ZVmQkrtJ646GlB8xAiqMnsKrB3ZwiDK98VejDL+9AwW9q1OZg0csjpGfkUDrVxwkEYVG34HI71XkY7kIUnJwfSrOEZshQOOvrWqJue9mOZiwA3OOhI56Ustu8sQbaDI2M84xTraVlk3S8OEAIFSRXUUe/zGMjMc4P8NdhkT2scQKl027RnJGRkUvlCaUySRjyyp/GhZW+w/vANrHAJpLyQ21sJY5C7AAY7VDEPs7aO3Ly7TjbgA1XdnmjkiV9hzgCpLi6MlqM5ViPyqC08ppHYhgVQEE96lgF1CJpYlJIZOWbsBUYaMT7oiBjJ+lVprmV2KtujOCwPaqU1y8cJZAdxPJHQ1IzTEzEF/OBC5yBWPPqMrRPAqAxl/vYxUunSPDZTTSxh2c/Ip54qzczRyxo8VspeNQXwO9IY6YbLREEhCOuc9Me9JDOiwsJI90oTIPWq8Us1xAzmL90eM1aSDbc7Qcqq4cnuKBkFs5eHzogFyOCfX2qXzxbxb3cEvweOfpVS5ubeINHErFE6YPSqdzfFbGMspMnuMEmgC/52y2k84vvkbKqOmKqQpIh8xlKlhkZPanXvn3kVvIPkgQZk5war3khmvYTGWECAAsASAO1TJXLi7MnkmMWBwxPWrFzq5MCoSEAGBVWaLChzzuyR9K5zUJishU8Be9crvE9CMoyR0VtqRbzFD5xwPet2zuQ5YZyFHPtXnVldbUaRm6EE/wA/6V0ejagDYmWQ7WZ+/fvWtOVyKkex0k0oyOarTOCze1UJr1QjMXHXGc1E14GaTtjnPrWrZhYtOQeKaT8oPtiqAugWx0OKfFOG78c0gCYYYirGk3n2W7RXJ8txtIPSqc0wbJzyRxWXe3qxKWLdMUho7e6j+ZgMFWHFZUwIHHUYzUWjawl1GsEzgSYBU+tXbhBwR178Umi0zMkXBDDtTUBO71PIq9LEQh9DVXBUg+gpWLvcryvhge4FMGWOfXpQQXkOelSxrsyx6CpBySRR1uXy7NY92Gc9PWubnuMwqwbnpR4kvxPdHy5PkjGBXPSX5349eo9adzFyNczZbcD196d5nGCaxobxGbZnp3qwbkFetK4XL7SkdeahkbeeDz2rNmvcRjBJyccUwXoIwuRikHMST3rWzktyP5VXk1UvmMjII7dqqXbvcMcMAR1HrVKXCwlx98dTQK5ea8dxjJBHb1qo7yyp5qsQQep70+H/AFalgA57mlud8WExlScnA6UCIt7OjLk8c/jTFYCPeoy2CCfQ1MmY9zD5jjORTMB4A6NsDHBBpiIHhkfa5YY700I0jhAcH2NW4Y1EGN3A6UpiURlosAgUXAr+UXmw46DgmnoqhnI6AYFTOjYWT7xxSKojTzSwyeq0riuVEDFWYj5c4NVp7LLrtwh6g1pyAFFUjAZs49ajkaMSqGQgc807jUrGQFnR2DdPWpfNljUMBketaiwpIpbGMnABomgjFuwIANIv2pUtr6RuCntmrZunwFzz2qGAboCiqOfaoo4pWYIxJUnoO/1pcovaNlgSRmQq7At3xSqs02URTt9+KmMOLlAMYVe4xV1RiMDAJJ4qkiHIrRJ5UOQuT0JqzDHMFDscnsvrU6QMyMeAPQ1Y2rFGW3ZO3j2NWkZ3RTCOwVcMDnoanJcRmNIz6c9qeWcxL8ud3fHSpQq4BdiGI/hrSxJ71NNC/LbeQACOKguo/ORY4GRG67zzms+9uY0lj8s7s9dozT22OJCjlWxn6VqQaHnBdO8iX/WKTn61Rtb1ns2ZztZWIP4GhWbyQMZ4+93qWOKGC3KzgSSE8ADoKAsLDItxbeYznaBjFE92MQgfMQwDCmJ5NqUO0h2O7aOQaJFG5uN7Hj/d/GpYEkcvnPcybQNgAye1ZjSQnzJipZt3Izx+VWoc20f2eYqTM2MLk1ItjDYeaiMJGfliaVhld1bEcrKGjPRc8VYs5o1kMLgfNycd6r3XntbxR/dG77vpRIIHuE8qNcwkZweTSGTy6hFbTG3jUgFDgBc1SilupoJPIySc5z2qXbJJfPdoB5ca456E0WZmEE0r9WJwB60DMuFZLNYnlbc3m/MP6VpuGmvUW4iVFbk4HaqEik2ytcERQrJndIQo6+ppI/EPh6K6YXGv6aH4ABu04/WhDSZrXDxWoZkjLqVKhfSs2yluZE8qWJYoAxdwTg+1TR39jeyeRb3sNyrLw1vIH7+1RHaZBFLG3koSZGPU4oDYhlubk+csaAxDgFecCsDUYJ3s5LsuqqAcLjJbmuo1W6trezLxyQRq/wAwQSA1gW89vJGsjzpMyt/qlIPNS1c0i2jPMfl6exQbwWAJA6YHNQNqJtykOG2qvP1Nb08ayxStNJHCqsMKWA5I54rmry2inSU/a41kL4LBxwM1nyW2NlUdrMfdeIYUZonBIU+vvV2LV4TGC7gbweP1rEl0m3a7TfcI+5yfvDBFMjthHdSI2xsf6sBwR36VaT6icjcGvWnmR75MFxke9QnX0jnmiGdqEkH1rBubJRbQlggeNAGBcAjvTvstvJK7PcKucj7464psi5rnXgBkE7RETn6HBrOvNUEgjWXIV8HI7cZqsY1V4xHho3jKMQcjkmqV2sclrvDBYwSrMxxjFJsOY21vjHK0sTg7Qu0ZxgV1GieKBJARfjaw6N7V5PPf2rkxf2hb9MDMo/xpYNVe3QpHOsyBcDB3DNRqiuY97jvradB5cit9DUEjorHIxXkNjq43CTzXtnz1ByCe1alz4g1FGBDxyptHzBh+oo511K9D0AyRjJJAxXMeJPESxxm3tGDFuGYdvpXLTa5cygE3CgHIYBu1ZpmDTPtYFCODnjP1pMlse908m9c559e1V8M5OSVIHNPghR8MJlRwecsMGkuWiY7hIuSMHDVNiNSCXdDiRCdp96f9okxtQ9smldo5IUVmXJ46jihdhDqzIWXvuHSnqMHLyw/LjjkmmW/mbRGMAluW9qlSULa/NtWM8Bs1HEqNIN8qhVHHzClZiHTDYWxkyEcCmpG4VSAMkbiCKLb95LKWZWAyBtPQUpdWiV/OUAfL160WAlABbYQNuMr7VFKVJK7idynj0NOZ90sQDqAeBg9TRfGKOJWICup796AILJJQQjjPBOf6U2WMARqHHPOKmWUMhKyqGAxjcKrt5RdVZ1O3nr3oswJowxQQYOD19qsELErRgDB6GohIBCW3qCTk5OMVEZFaNcsC7EHg07MLj1hkkZgvKKMtz/Kl8tBGCfm3Lk+1WbdTGzy712yYwQeMVA+w70Mi7CT0YUrMVxkCl2AYjplRiiNEcM0nUNhRVuCOIWyYkTeOnzDJqRoFJWYkYzTsxNkDAEK23p6VHInmyYj5J6g9qdPOftKwKhwOpxVrOXKwKBhcHIxTSJuVbeBAWR26DoOKmVUjKqAAeue9R+UiHzHdiwycVaiRjIJNm4FeTVWJciCSLe4l3Z3cdKsPbM0seyQARjoe9SPCuxXCkYPHOKcxGxigLNjsOBVWFcics0hWJzx1FTRRhCULlg/OP6UqxGOAFwzM3UrS2/zoHPyqgPXrTsIHd4kxEN46DFLI7Rosjqcgcn0qRJmZS8SjB6k1DE5l3LLGWbsoq0O9j2e1tjDDLudfnOVGenpUm2Aq6kHKLyR3NTXawo6uWGVwcdqdI2xFkZQpc5AH9asRBFOd4QL8gHeo7iaWPdIFV4scsD0/CmyTMhdYFV1/iIPeiycyJjgqOWPpSuBLFcgW32ifG5+E4ycU4XXlQifgs/BHpUUvli5QrCTD3Oen4VK8K3YeADy0HIIPNAETK7XEUxBYnJVQazbq6uZLzyYhznLc9hWs0qRzI2wBIhjJPSqBtZ5LprqBI0jYYc+tIBgkmM6uXwo+6Dzk1ajYQgXBILMMYA705YipRVQyDOd1EzG4vUjjAVEycY60gIkuDLEYtp8xpOEPHXuawfiT4wt/B+lQpFALvUrptttbKSQzepA5wMj69K25EcawpJAAHGDwT71zPw70mDxZ+0pfT3Si4svDFsJIlflfN+UKfwZmP/ARQjSCuyTw38CPFvjoR678TPEVzYrMA8el2wG+NTyAc/Kn0AJ9ea7dP2ZPhksQVl1Z2x983nP6LivbxXj/AMSfizeeE/iv4Y8GQadbz2mqmL7TPIxDoJJCg2444xnnOas6ThvEv7MS2OdR8A+Kbyxv4vmjhvG4Y+gkQAr+INeLeOPFni+x0jUfBfiyGa01qGdPNm+600YzlWI4IPBDDgiv0C7Yr5y/bM8J2t34QsfF0cSre6dcLbyyAcvC+cA/RsY/3jQKxj+Ef2bfCXiTwtpOvW/irVxHqFrHOFCx/KWUEjp2OR+Fcr8avgtbfC/w3Z+KtA17ULqaO+SJ/OCjywQxDDaPVQPxr179kHxB/a3ws/sqRy0+jXbwYP8Azzf51/mw/Cuq/aI0ldY+DfiaAoWe3tvtSY7GJg/8gaBngPwf+Btp8SPBw8Xa94h1K2ur26lCrEFYMqnG4lhnJO6uq1v9mLwnpGjX+q3HivV/JsreSd/kj6IpY9vavZvgppR0b4UeFrBk2ONPjlcf7Tjef1aub/ai146H8HdWRGCzakyWKc9nOW/8cVqAPOvD37MvhLW9B03WLfxVrHk39rHcINsfAdQ2OnvXO/Fz9n7S/A3gPUPFGk6/qV3c2LRny5ggXazhScqM8ZzXt37Murf2t8GNBLHL2ayWje2xyB/46Vro/i/pv9r/AAu8U2AGWk02ZlH+0qlh+qigD4++DHgaL4xeKNWTW9Vu7NbK0jkD24UknIXBz9CfrXsP/DKHhj/oatX/AO+I/wDCsD9h21JufFt6RwEtogfqZD/QV9XUAfnp4stE+G/xM1jw9oc9zqkVrtgjE4GZJWRTyq9cEkDFes+Cv2ctf8SQx6t8QNcm05ZsOunWwBlUHnDE/Kh9gCah+D+kW/i/9p3xVr11Gs1vpN1c3MYYZHmeZ5cZ/Dkj3Ar64FAWPEE/Zk+GSxhWXVnbH3zec/ouK43xh+y1HDA934H8Qzx3SfMtrqGCH9hIoGPxBr0D4jfFm+8J/Fvwx4Lh0+2mstU8r7TPIzeYnmSFBtwcDGM85zXsNAH55rNqOn3974a8R2TafrFoGGGXaWYDPPbnqCODXoHwS+BujfEbwSPEmpa9qNpcvdSwtHAEKkLjnkZzzXa/tneFYH0PSvGdrGI7y0nFncSLwXjYEoT9GBH/AAKup/Y+/wCSPJ/2EZ//AGWkkkJKxz3/AAyj4X/6GnV/++I/8K8DtfA9pL8bD8ODqV2NOGqPZ/aBjfgZ+bHTPFfoXXxFp3/J4Lf9jDL/AOzUxnp3/DKHhf8A6GnV/wDviP8Awrzv45/BDRvht4Pg1/Tdc1C8ne9S32TqgUBlY5yoBz8tfadeDftmf8kptP8AsKxf+gSUAeffC39njQfGfgLSfE154h1O2uL+NneKJUKqQ7LwSM9q6v8A4ZQ8L/8AQ06v/wB8R/4V6J+zb/yRPwx/1xk/9GvXpdAHwD8JfhxYeOPiPqnhC+1S8trWwSd45YQpYlJAoyDwMg5r2/8A4ZQ8Mf8AQ06v/wB+4/8ACuK/Zh/5OA8S/wDXG8/9HrX2JQB8F/H/AOGGn/C680WHStWvb3+0YpmdpwqldpUADb67q9O8I/sy+HNc8K6PrM3iXVYpb+yhuXjRI9ql0DEDjpzVH9uL/kK+Ev8Arhc/+hR19GfC3/kmvhX/ALBNt/6KWgD5i+MfwD0PwD4CvPE1hr+pXVxbSRKsUyoFO5wvUDPevMtPsL3xdrPhjwnaSMLnU3j86TrtB6sfooZvwr6y/aw/5Ipq3/Xe2/8ARq15L+xp4XfUfEGqeNLxd0enRCytCRx5jD5iPogA/wCB0rXYHV/8MoeF/wDoadX/AO/cf+FcD8bPgXovw68EN4k07XdRu7hLqKERzKgXDZ5yBnPFfZteJftgf8kdk/7CFv8A+zUwPH/gn8DNG+IvgkeJNS17UbS4a7lhMcKoVwuOcsM55rvv+GUPC/8A0NOr/wDfEf8AhXQ/se/8keT/ALCM/wD7LXt1AH59aN4AbVfjNN8M7XVLlNPj1CaF52xu8uIMS23puwv5mvdv+GUPC/8A0NOr/wDfEf8AhXHfDP8A5PD1f/r81D/0B6+wKAPiH48fCDw98M9F0y50/W9SvtS1C5MUMUwQKFUZZuBnOSoH1rPsomGmRpcsWkjChmHdh1r039tFsal4HB+6JZyR+MVeaHfHEi4++5/AZrOZjVYxM/ay6oCBjBPc0+QTi7ycfMOMVLOojKlBjHLVPO0bRo7Y3HGcVBgZ722+LnllOSfSpB+6tQqsQWPHvVp2R5CkQwhHJqSODfGRkAp0IpgQ27+eMSEDaMmlWUbduCD2xUcT7I5B8pbPzcU6EyNNuTB+XC5FMC0q7dhdgRjkUqBDltuyM/rUBjnEqeaQuehAyKsO6RnDAv7CmAxVjCkcBR0pq7hIDFna3UjrSWskbRyDaevGe1SMWQHY4AIyBT2A9fKrLKvmMwPf34qC7WScSBHLSIOBnimPIsv74OQy9BmqjSTvcCRBmMHD4NNCLkDKtrvKAOBhlx3p+neVJG6Rq3JyQO1PRhIESKP7x5xU0EcdrbysZPL3c4NAyZ4WOzoF44qG4mfzA0beXGnX/aoiuFmUF2IGODjrTX8qU+VIuMYxnvQBlyS3NxLJbrEDv5LCtPY2wKzGMKoHpk0sE8ccUyLEgJYfNjkfjUUoe4WR5GwAOMVN7jEhu3jfDEYJPOelQyzyo8lyv3OhJOKqJIxcJgHnGBV77G4jEM3zJzuIOKBDIIpbnZOz7VP3R/eqn+y+pf4m/EmeQDzBNEmf+Byf4CtFZXUIrIPLUELj+Gs79lhi/wAQfiS5GCbiI4/4HLVI2pbn0nXyZ+0N/wAnK+CvpY/+lLV9Z18l/tDf8nKeCvpY/wDpS1Ubn1pXkv7VKq3wR1zcM7ZLcj6+cletV5P+1N/yRHXv963/APRyUAeIfsd6tJo/j+90C5YrFrWnLcQgnhnT5h/46X/KvrzV7GHVNKvNNuBmC8geCQf7LKVP6Gvib4H20+rfGHwJFZN5babYedcSJ12BZCQfruVf+BV9yDpQBDZW6WlpBaxDEcEaxoPYDA/lXzP+13eSa14m8HeBrU7nnka5lUH+8di/oJK+nq+S/j+J/D/7Q+ia7dDzLW/s0jhLdIzhoyB9CQf+BUAdN+xpqDR6R4q8MSufM07UBKqnsHBU/rH+tfQ99brd2Vxav9yeNo2+hBH9a+VP2fb06V+0FrmmsdsesWTyKPVhtf8A+Lr6yoA+c/2M9Oaw0fxgjjDx6otuc+san/4qvoe6mW3tpZ3+7EjOfoBmvOfgrov9izeOogmxZfE91In+6VRh/wChV03xMvxpfw88S6gTjyNMuGB9/LOP1xQB88/sYTfbPEvji+Y5ebyXyf8AaeU19V18nfsOf8f/AIu/65Wv85K+saAPF/iZ8IdV8XfFXQvGlrq9pa22l/Z99vKjF38uUucEccg4r2ivH/i18cdO+G/iaHQbzQLrUZJbZbgSwzKgwzMMYI6/LXN/8NJN/wBE08Q/l/8AY0AdP+1XEsvwT1okcxy27j6+co/rWd+x9/yR5P8AsIz/APsteafGT42Hxh8PNT0A+B9Z0v7SYj9quf8AVptkVuflHXGPxr0v9j3/AJI8n/YRn/8AZaAPbq+fLX4HeIYvjkfiE2r6cbA6o979nG/zdhzx0xnn1r6DooAK8G/bM/5JVaf9hWL/ANAkr3mvBv2zP+SVWn/YVi/9AkoA679m3/kifhj/AK4yf+jXr0uvMf2aXD/BPwzg9IpR/wCRXr06gD47/Zh/5OA8S/8AXG8/9HrX2JXyD+zHbyr8f/FeVP7mK8D8dD9oUV9fUAfJf7cX/IV8I/8AXC5/9Cjr6N+Fv/JNfCv/AGCbb/0UtfOX7cX/ACFfCP8A1wuf/Qo6+jfhb/yTXwr/ANgm2/8ARS0AcP8AtXAn4K6sByTPbY/7+rXS/BHwmPBnw00bR3TZdtF9ou/UzSfMwP0yF/4DW54y8O2/ijTrbTbzBtkvYLmVCOHETh9v4kCn+Ndet/C/hLVvEF1jy9Ptnm2/3mA+VfxbA/GgDbrxL9sD/kjsn/YQt/8A2avXPDl3Nf8Ah7S764x59zaRTSY6bmQE4/E15H+2B/yR2T/sIW//ALNQAn7Hv/JHk/7CM/8A7LXt1eI/se/8keT/ALCM/wD7LXt1AHz98OPhd4ksfj54h8eatbpaaZ9puTZgyKzz+YSA2AeF2k9eelfQBYAEkgAdSe1UrHVtL1Ga6t7DUbW6mtHMdxHDMrNC391gDlT9a8t+MXw08aeMrCeLSfiDdW0LDjTJYlihk/2WeMBj/wACDCgDxr9o/wAVaf45+Jei6FoUyXlroYf7TcxHKGQsCwB7gBQM+pNY0ke0q5AIU8D0rl9Jsrzwfrt54Q8Q6V/Z+ro/EnXzfQZ6FSOQRxXWOAJUjI4Iyfeoluc9Vu5UMoa8K4OSOT7VK6wNKUVTuA6VIfLWVohgcA5xyfanXBIdSqjIH3sdqmxkVwPIdYxznk+1WmZI04O1j2FV4oZTulZhliAP9kVKyRL281yOOeaYFOOKU3TxkgoTnOOtXYGQSbFwPL7E02LzPKO3nHX1pIreHf8AK2SwyfWgCc73kBbhR0pQuHJ3jGMDIoG/7i87eOe1Ee0Ljqx7GgCCI/Y1kL/NzngZzTrbe6FiFVXzwe1KI5FwCPbFPQxDMack9jVWA9AS1nBAhmBLY+U1ZFg9nERK5JY5YA1edoYjCkPbB3Y61my3Mkt1KjgsFOaYFyyuj9qzbRYONoLdBUUjSSGbzDkA43Z60wTrGhzwX54PNV7i4KBX3KIl+8g5JpAaRXdcQhZRtjXd/wDWqrdXpe4wuGKnJHtVYIbqI3Fu/lBCAQT1qCztnNyGlkUGViPlPakBrLI08fm2yquw/MD396BNLIWFv8wC5OO9QvPFZu0CkBG45/i9qg+1NaoykJEmOCD2pDJrY4vJIwMO3JIHT8asmSafdEpwB3J71l2klw0yNGFKlS3mH+KrarPBNF5joiMTuGeaYhqM8LNHJJvUcls4/Cov2W3A+JPxHi6FpYnH03yf41NsWSZo0cFDzknpXPfDLVYfB37Q08d46w2Him18qKRuFE2Rgfiykf8AAhTRrS3PrCvkz9ob/k5TwV9LH/0pavrOvNPHXwnsPFvxF8PeNJ9TltpNH2brZYwwn2OXXnPy8k54PFUdB6XXkP7Vsoi+CesA9ZJrdB/39U/0r16vmD9s7xnarpeneB7WZXu5JheXirz5aAEIp9CSScegHrQBlfsS6I02reIvEkq5EEMdlEx9WO5sfgq/nX1NrupQ6Pomoatcf6mxtpLh+ccIpY/yry79lXQho3wf06d0CzarLJeue5BO1f8Ax1R+daf7SGrLpHwa8RyFsPdQraJjuZGCn/x0tQB6LYXMd7Y295Ecx3ESyqfZgCP514L+2TobXXgXTPEcC4n0a+ALgciOTj/0JUr0b4F6t/bXwk8L3rSb5FsUgc/7UeYz/wCg1rfErQV8T+Ate0Irua8s5FjGP+WgGUP/AH0BQB8lWGqQaZ8V/hx4vt5MRaiIo5yOMb/kYH8JD+VfbQ6V+cf2pH+HVs5nSPUtF1MbI2cB9hBPA64DD9K/Qzw9qCatoOm6pGQUvbWKcEf7Shv60CRNZWUNpJdyRLtN1N50nu21V/korzv9pa+Fh8FfEjbsNPHHAv8AwORQf0zXp1eD/tk6gLb4W21iD899qUSgeoVWY/qBQM4P9h5wureLYTwxgtmA9gz/AOIr60r40+EerWfw2+NFtFezLDpGu2Eds0zcLHIVXBJ7fOuM/wC1X2WDkZoA+LP2xAf+FuaZ/wBg2H/0bJX2fbf8e8Wf7g/lXlXxS+C+m/EDxjo/iO71aaz+wokU9ukQbz0VywAOflPJHQ16yOB6UAeS/tUOE+CWugnG57dR/wB/krL/AGPv+SPJ/wBhGf8A9lrl/wBsTxhC2k2HgHT2E+oXcq3V3GhyY41BKKfQsefovvXUfsff8keT/sIz/wDstAHtxr5Xsvih45k/aTPhB9cY6GNZktvsvkR48sZwu7bu7etfVFfEWnf8ngt/2MMv/s1AH27Xg37Zn/JKrT/sKxf+gSV7zXg37Zn/ACSm0/7CsX/oElAFX9kXxnpd14IXwdcXSQavp00jJbyna0sTtuDLnrgkgjtx619B18F3XhzT9V02y1CIy2d9FbxYuYDtOQo6+v161PaW/juWH7NB8RdYWIDiM3MvT/vqp5kTzLqfZ9jY+FdK8R3P2G206z1vVFM04hVVnuFXqzY5IyRz6mt6vj39mC2ubT446lBd3019OukvvnmYszEtGeSSTX2FVFHyX+3F/wAhXwl/1wuf/Qo6+jfhb/yTXwr/ANgm2/8ARS185ftxf8hXwl/1wuf/AEKOvoz4W/8AJNfCv/YJtv8A0UtAHUV81/toeLjZeHtM8HW0mJdRk+1XQB6RIcKD9X5/4BX0mxAUknAHU+lfnn8atfm8b+OfEPiZH3afbXC2VoexjXIXH1wW/wCBUAfevg3/AJFDQ/8AsH2//ota8q/bA/5I9J/2Ebf/ANmr1bwb/wAihof/AGD4P/Ra15T+2B/yR6T/ALCNv/7NQAn7Hv8AyR5P+wjP/wCy17dXiP7Hv/JHk/7CM/8A7LXt1AHyH8MLu5tv2vddt4ZWSK6u7+OZAeHUBmGfxUGvryvjv4dED9sXU8nGb/UAP++Hr7EoA+Wv2xrWC38S+B9UiQJdO8kTSDqyq8ZA/As351x85L3RYL8q+1dx+2ip+1eB5DwguJwW9OYq4RlcriNs7Tk+4qJGFUrtgSCTacjv61djEe3dyZGHCmmTZWNOyk9xUzhWMYVhu747UjErCJp5RGoww5PNPu4oo5UYEq/RsDOKkj3R3DlCSx65prRSGYlzgN0JoAazwqxMPzMRyc1FborW4mAYlScHpUiQxwGQO4dm6HpinQyfaFMCDaq9T60ANszI0jiQYJ53VNIQoAK/MD1HeoP3ttuyAwPTmokkfeXdSeeRTAthyjbmOM8AVCoVbshlIeQZBqSVRO6k/Lt5AqvJIqSCQHJHFUhHo13qMcQiMYJYYGPw61nmS7kuHYBkRx9/Fa1xaWywKQq7wBg+1VYbp50aIcEnjHYUDGW1rdRxNPI4dRxjvipFWKKPEwBZuRxU06yRWW1SWPU0kEcb2XnzMA3b1pAQJHIJZIogfLfDZxgVeW0dYkLY3DnNUvt5crFH8oT+dSfbJTbmNkKN3Y0gKWsT7toiTLgg8fWkgRb+dkuGKBRwvdjRHG1tl5HErStwT2rQtY0s7iGRk3+vHr70AWrazOz5yREgG0DrTb60MhQm5HBx0q3GLjz5GkT92x4APSszW1azH7l2kySQDQwLcsa2toFjAkcnqK5fxL4U03xPp62M0jW92rGS2ul5aF+/1B7iteFry8075YsSL2B6VNhoXRgArEYyfWkiloZGh/Fn4q+BYk0vxL4eXxVZwDEd7C5ExQerKDn/AIEufc1vL+1JpgG2bwNrKSj+ASKf6D+VVLjUkigeNH/fn7746D0FMtrlWLSqgOO+eT71SZvzlTXfj94/8Q20lv4M8ESaYrjH268zIUz3GQqg/XNeU+Jvh/rx0a61jULh9X8QXsommYuXbbzuwT95un4DAr2y/uVlsjEjbcLvPOaw5bmW/RGUF4olwD0GfSlclzYnhz46+MtH0PT9GsPhezW9hbx26Ymk5CqBn7nfFcx8VviN41+J+jWnhibwY+jRreLM8nmMQ2AQA2VGAN2fwru4/s9qIbWAMZJOXOc84rMiikk1qWG+BCoCSV7jtRzMfOznPhh8U/Gnw28Of8InH4KOrJDcySRzeay8NzgYUgjOTn3rtT+0J8QNgc/CuTaec+bJ/wDEVUhsU/tJzECkRYcN1UHsK29YvHgEdvEhChQAPWjmDnZwHwL+HHhP4rap4v1fXrK7sPJvleG0tbjasQkLsyElcnBGB0r690XTLPRtJs9J0+PyrOyhSCFMk7UUYAyevAr408MSfE34dXur/wDCJSaa9pqk4mZ7gKzNjOBgkYI3Guoi+IP7Qc/Ea6MMjOfKj4/WquaXR9X5r5I/ab8RweMPiLongzSpxcW+js0t68fzKsjEbhkf3VGPq2Ko6xrfxu1+1lg1bxhbaZaMCsiWW1GI7jKLn/x6qvhPQ9N0DTLiG3R57q45nvJBl274HoO/vQ2JyQa7oFjrcE1hfEhCA0cyjLQvjt7eoqz4S+KvxL+H8S6RdW0Xi7SLfCRMzHzo1HQBhz07EH61cv3dNMjZEUBwMjvVS3gkfUoJJYhFG2Adh5Htj3rNNohSsdtH+1Lp6pi68C6vFKOqrKpGfqQP5Vka3+0N418QQPZ+C/Bbac8gx9tvX8zy/cAhVH45+lSzzFsW0UGwL1Zu1Z9vbx3N88EshEaEZwevtT5mVzHBWXhi/jnv9b1y/Oo63eK5luHbeAzAgnd3+v4Ctj4V/FrxR8N/C3/CM2/gr+0lW5km89pWXJbHAAU8cda3teA2rbWjRhPf0rMtrPK+fvDNH0QVCmxczOpX9pHxoxIX4Z5I6gTyf/EV4/b6t4og+KbfEr/hFpTL/aLXf2HcR8zZ+XOM4564r0GK6kmuvLi+TaOW9TUbpcJcFUBmfcNzdh9avmYcx0En7S3jCM4f4bqp6c3En/xFcd8Wvib4u+Jfhm38P3PgZ9MQXSXCzrIzZIDDHKgY+br7VZ1SKVbqBSp+8Sxq7esQQBuMSJwfQ0c7DnKNvbSWej2doXVSI1Vh7gYq9p1vCgdj/CMZX1qv5H2u0QnLtyOD0x61etkNvagnBJAJqSHqcv4c13xD8PviHc+LNM8OtrUV5ZmEIHICZK5yQDyNv613w/aT8Zk4Hw1Gf+viT/4iuXkvLhcwovyvxgdabDbTi8USyFSBzk9c9KrmaHznN/GDxf4o+K95pck3hF9MfTUlQBHZ9+7af4gMY2/rXe+Hvj74w8P+HtM0QfDoyrYWsdssjzSKXCKFzjbxnFZ80QglWRHBLYyKhkne5kCsdqAdfSnzMPaM1vEf7QfjnV9A1DSrfwG2ny3sDwLdJK7NFuGNwBUc4PFeVX/hu/tvAsWlxWpe7aYXEiqQSTzx+AxXa3zNHCscLFwT1B5qZJGktQIwzOPQcincTmze0z9ovxZpek2Wn/8ACvAyWsCQB2uHG7aoXP3Pauc+KnxY8V/EjwofDc/gdtOR7iObz0lZsFc8cqB365qtezu7wx+WW55BHenzXbLGECnzG+UL60cwe1JfhX8WPFXw38Knw1b+CDqKR3EkxnaVl+9jjhSMcdc12C/tL+MGOF+G6k+1xJ/8RXIFmtbNt6bGK8E9KqQ3UkVqg2ZlY8FT1pczD2rOXtta8V23xOl+I9nobQ3g1Brw2RJPDk7k9SpBIz717Ef2lfGKjn4bAD3uJP8A4iuWy9sgkkbMzDJ9qdG4ly1yCO496fMHtWZPxe+JmvfE7RrPSrzwM2n3FrcedBcxzMxXIwy4Kjg8fkKdpJubbTohcMskqovmEeoHNKjma+QIm4Z/AD3q7cJtmdIxj69KTdzOU3IbcI7QI2d2W4FRW0R87PKuTwCanggk8g7pMFDkehqeCSIwCV1O7HUUiQ2i3YuxyT1zVeWRZpcMGCjkUkweeWOLdhX55qaSxaCRedyA+vOKYEU0Ykt2LDDjhTUcf+jRZ5zjn3qXUzIyp5GM981FHsHlys3zDggmiwDLi3nn2vkqo7A00Rrgksc9Mg1bkkLMBGOPQGq3ltI7YBUg9CKdhDp3IEag5JwPwpZbQSMI4+gGSajuyQUUoS4PUVpRBRAXb7xHWqSGdlfwzyWYnTg4HU01I4Le2B6zkZbB6GiigCxG8kttvchVIwCTzT7WwWWzxHJgD1NFFSC1KWkWAhv5EnYOzHI9hWncR2/2lVyMEdCaKKQyrciFGHC4QcZNKzzThEjVSyjOemKKKYkakcshifnAXlunNYkuoRLcjeBxxljmiiktxjrHUALm4jjX5T0APrVW4N5DO0s+AmMIuOfrRRSZSK9vYS3spEg/dIMnc3rVy0jSHeHT92o4HtRRTGVWG+5ZCpEci5bBx8tQQq0SSQwENGp4XsKKKQGjZ28kkIuIULOBy5PBPtWda2GqXOoPOflGQpfdwKKKAOsU28V6ioAzIMZ9TiquoGRbuOWYDYGzn3oooGZZlS9vyHQHywdqZxzUn2i5jeSFVSPcDyCD+GKKKARVs7N5pJ98qjaev8qhNtHbC4LSB3YnZjgc9sUUUhrcpafafaSwu5cYPH09KsarHBFlozsliAKgHriiimN7DYZ9ls0lyxaWT7qddvpWRHFe2rMAWzK3zM386KKkDQTRp2KzPKWQ/fGeSKramzBxHaRqgY7SPUDrRRSkBYniS30sOHCMuMYPStC1liW0VlddoGWORzRRVLYDB1O4Zn+0KoZU6EU2G5neBIXj5mIC5NFFBL3OgEVvp9mpUgHGCOpY1jyPI5MR+UP83JoooQMoTZW7hKfMFbafrV2SK5a8Rp0GGHytmiinbURYuLaVIR8qycZ696reSRavEo2uwznP3aKKBGbOWjeGFAvmcg4q5bSJbyMqjbIcZ5oopIkWFYXZy4IwT19aqSQi5mjVGVWU8tRRVAXL2Dz4BFKAyqcZ7VTl06W3uICuzys+v3aKKEDJtSVHaMWwMkw6gHqKi09pmWRJ49snp6UUUhIgsVeG5KRpuZyTk9qsfZrhr0LM2I/vE5oooEW7w5hCwAZ9R6VDDCBtjRshhg+1FFA2S7VtxhiHUdD3FU53Mzlklwi9s0UVQbDZC5QYPzCmPCmwLtzzmiimgJgY1jVzk+nOKsNCTmaMgZ656iiigEKiNEoMrBvrULurBhG2B6UUVQH/2Q==";

if (typeof globalThis !== "undefined" && globalThis.__SCRIPTABLE_TEST_MODE__) {
  globalThis.__TEST_EXPORTS__ = {
    CONFIG,
    DAY_OFF_IMAGE_BASE64,
    formatISO,
    parseISODate,
    addDaysISO,
    getMondayISO,
    formatRemainingTime,
    parseScheduleHtml,
    computeRefreshDate,
    loadDayOffImage,
    fetchWeekSchedule,
    findNextWorkday,
    diffDayLessons,
    diffWeekSchedules,
    renderFullWeekHtml,
    getWidgetOpenUrl,
    buildWidget,
    main,
  };
} else {
  main();
}

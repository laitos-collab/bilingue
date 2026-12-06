import { device } from "@shared/device";
import { measure } from "@busy-app/busy-lib";
import manifest from "./appmeta/manifest.json";
import { WORDS } from "./words";
import { ascii } from "./text";

// Bilingue: an uncommon French word each day.
// Front: the word, then its English translation, in turn. Back: the definition.
// Wheel: other days' words. OK: back to today. Start: French / English now.

const APP = manifest.id;
const FR_MS = 7000; // the word stays this long on the front
const EN_MS = 4000; // then its English translation
const BACK_W = 146; // the back display is 160 px, the right 12 px are the status bar

const report = (err: unknown) =>
  console.error(`${APP}: ${err instanceof Error ? err.message : String(err)}`);

const DAYS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const MONTHS = ["janv.", "fevr.", "mars", "avr.", "mai", "juin", "juil.", "aout", "sept.", "oct.", "nov.", "dec."];

/** Days since 1970-01-01 in the BUSY Bar's local time: the word changes at local midnight. */
function today(): number {
  const d = new Date();
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}

function dateLabel(day: number): string {
  const d = new Date(day * 86400000);
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

function wordFor(day: number) {
  const n = WORDS.length;
  const w = WORDS[((day % n) + n) % n];
  return { word: ascii(w[0]), kind: ascii(w[1]), def: ascii(w[2]), en: ascii(w[3]) };
}

function textWidth(text: string, bold: boolean): number {
  const node = !bold
    ? { type: "text" as const, id: "m", text, font: "small" as const }
    : { type: "text" as const, id: "m", text, font: "bold" as const };
  return measure(node as never).width;
}

/** Splits a text into lines no wider than the back display. */
function wrap(text: string, maxLines: number): string[] {
  // One measure per word (measuring whole lines again and again is slow on the BUSY Bar).
  const width = (s: string) => measure({ type: "text", id: "m", text: s, font: "small" } as never).width;
  const space = width("a a") - width("aa");
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  let lineW = 0;
  for (const w of words) {
    const ww = width(w);
    if (line && lineW + space + ww > BACK_W) {
      lines.push(line);
      line = w;
      lineW = ww;
    } else {
      lineW = line ? lineW + space + ww : ww;
      line = line ? line + " " + w : w;
    }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = kept[maxLines - 1].replace(/\s*\S*$/, "") + "...";
    return kept;
  }
  return lines;
}

// ---------- State ----------

let offset = 0; // days away from today (wheel)
let showEnglish = false;
let shownDay = -1;
let stopped = false;
let flipTimer: ReturnType<typeof setTimeout> | null = null;
let drawing: Promise<void> = Promise.resolve();

function queue(work: () => Promise<unknown>): void {
  drawing = drawing.then(work).then(() => undefined).catch(report);
}

function drawFront(): void {
  const w = wordFor(today() + offset);
  const text = showEnglish ? w.en : w.word;
  const width = textWidth(text, true);
  const fits = width <= 70;
  // A thin flag under the word: blue-white-red for French, red-white-red (Canada) for English.
  const stripes = showEnglish ? ["#E02020FF", "#FFFFFFFF", "#E02020FF"] : ["#2050E0FF", "#FFFFFFFF", "#E02020FF"];
  const elements = [
    {
      id: "word", type: "text", text, font: "bold",
      color: showEnglish ? "#FFC870FF" : "#9FD4FFFF",
      x: fits ? Math.floor((72 - width) / 2) : 1, y: 1, align: "top_left",
      width: fits ? Math.max(1, width + 1) : 70,
      scroll_rate: fits ? 0 : 1500, scroll_start_delay: 800, scroll_repeat_delay: 1500,
    },
    { id: "s1", type: "rectangle", x: 0, y: 14, width: 24, height: 2, fill: "solid", fill_colors: [stripes[0]], border_width: 0 },
    { id: "s2", type: "rectangle", x: 24, y: 14, width: 24, height: 2, fill: "solid", fill_colors: [stripes[1]], border_width: 0 },
    { id: "s3", type: "rectangle", x: 48, y: 14, width: 24, height: 2, fill: "solid", fill_colors: [stripes[2]], border_width: 0 },
  ];
  queue(() => device.DisplayDraw({ application_name: APP, priority: 50, elements } as never));
}

const DEF_LINES = 4;

function drawBack(): void {
  const day = today() + offset;
  const w = wordFor(day);
  const lines = wrap(w.def, DEF_LINES);
  const when = offset === 0 ? "Aujourd'hui" : offset === -1 ? "Hier" : offset === 1 ? "Demain" : dateLabel(day);
  const t = (id: string, text: string, x: number, y: number, font: string, extra?: object) => ({
    id, type: "text", text: text || " ", font, color: "#FFFFFFFF", x, y, align: "top_left", display: "back", ...extra,
  });
  const elements: unknown[] = [
    t("b-word", w.word, 1, 0, "bold", { width: BACK_W, scroll_rate: 1500, scroll_start_delay: 1500, scroll_repeat_delay: 2000 }),
    t("b-kind", favs.indexOf(indexFor(day)) >= 0 ? `${w.kind}  - * favori *` : w.kind, 1, 12, "tiny"),
    t("b-en", "EN: " + w.en, 1, 59, "small", { width: BACK_W, scroll_rate: 1500, scroll_start_delay: 2000, scroll_repeat_delay: 2000 }),
    t("b-when", `${when} - OK long: quiz  Start long: favori`, 1, 73, "tiny", { width: BACK_W, scroll_rate: 1200, scroll_start_delay: 3000, scroll_repeat_delay: 3000 }),
  ];
  for (let i = 0; i < DEF_LINES; i++) elements.push(t(`b-def${i}`, lines[i] || " ", 1, 20 + i * 9, "small"));
  queue(() => device.DisplayDraw({ application_name: APP, priority: 50, elements } as never));
}

/** Alternates French and English on the front; also notices midnight. */
function cycle(): void {
  flipTimer = null;
  if (stopped) return;
  const day = today() + offset;
  if (day !== shownDay) {
    shownDay = day;
    showEnglish = false;
    drawBack();
  } else {
    showEnglish = !showEnglish;
  }
  drawFront();
  flipTimer = setTimeout(cycle, showEnglish ? EN_MS : FR_MS);
}

function restartCycle(): void {
  if (flipTimer !== null) clearTimeout(flipTimer);
  shownDay = -1;
  cycle();
}

// ---------- Favourites (kept on the bar, written only when one is added or removed) ----------

function loadFavs(): number[] {
  try {
    const raw = localStorage.getItem("favs");
    const v = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(v) ? (v as number[]).filter((n) => typeof n === "number").slice(0, 60) : [];
  } catch {
    return [];
  }
}

let favs = loadFavs();

function indexFor(day: number): number {
  const n = WORDS.length;
  return ((day % n) + n) % n;
}

function toggleFav(): void {
  const i = indexFor(today() + offset);
  const at = favs.indexOf(i);
  if (at >= 0) favs.splice(at, 1);
  else {
    favs.unshift(i);
    if (favs.length > 60) favs.length = 60;
  }
  try {
    localStorage.setItem("favs", JSON.stringify(favs));
  } catch (err) {
    report(err);
  }
  drawBack();
  flashFront(at >= 0 ? "RETIRE" : "FAVORI !", at >= 0 ? "#A0A0A0FF" : "#FFE040FF");
}

/** A short word on the front for a moment (then the cycle goes on). */
function flashFront(text: string, color: string): void {
  if (flipTimer !== null) clearTimeout(flipTimer);
  const elements = [
    { id: "word", type: "text", text, font: "bold", color, x: 1, y: 1, align: "top_left", width: 70, scroll_rate: 0, scroll_start_delay: 800, scroll_repeat_delay: 1500 },
  ];
  queue(() => device.DisplayDraw({ application_name: APP, priority: 50, elements } as never));
  showEnglish = true; // so that the next cycle() shows the French word again
  flipTimer = setTimeout(cycle, 1500);
}

// ---------- Quiz: which English word is it? ----------

interface Quiz {
  idx: number; // the word asked
  options: string[]; // three English words
  answer: number; // the right one in options
  pick: number;
  result: "" | "ok" | "ko";
}

let quiz: Quiz | null = null;
let score = 0;
let asked = 0;
let seed = Date.now() % 2147483647;

function rand(n: number): number {
  seed = (seed * 48271 + Math.floor(Math.random() * 1000)) % 2147483647;
  return seed % n;
}

function newQuestion(): void {
  // Half the questions come from the favourites, when there are a few.
  const idx = favs.length >= 3 && rand(2) === 0 ? favs[rand(favs.length)] : rand(WORDS.length);
  const short = (i: number) => ascii(WORDS[i][3]).split(/[,;(]/)[0].trim();
  const options = [short(idx)];
  while (options.length < 3) {
    const o = short(rand(WORDS.length));
    if (options.indexOf(o) < 0) options.push(o);
  }
  // Shuffle, remembering where the right one went.
  const right = options[0];
  for (let i = options.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    const t = options[i];
    options[i] = options[j];
    options[j] = t;
  }
  quiz = { idx, options, answer: options.indexOf(right), pick: 0, result: "" };
  drawQuiz();
}

function drawQuiz(): void {
  if (!quiz) return;
  const q = quiz;
  const w = WORDS[q.idx];
  const word = ascii(w[0]);
  let line = `< ${q.options[q.pick]} >`;
  let color = "#FFC870FF";
  if (q.result === "ok") {
    line = `BRAVO ! ${q.options[q.answer]}`;
    color = "#50E070FF";
  } else if (q.result === "ko") {
    line = `NON : ${q.options[q.answer]}`;
    color = "#FF6050FF";
  }
  const scroll = { width: 70, scroll_rate: 1500, scroll_start_delay: 900, scroll_repeat_delay: 1500 };
  const front = [
    { id: "word", type: "text", text: word, font: "bold", color: "#9FD4FFFF", x: 1, y: 0, align: "top_left", ...scroll },
    { id: "s1", type: "rectangle", x: 0, y: 14, width: 24, height: 2, fill: "solid", fill_colors: ["#202020FF"], border_width: 0 },
    { id: "s2", type: "rectangle", x: 24, y: 14, width: 24, height: 2, fill: "solid", fill_colors: ["#202020FF"], border_width: 0 },
    { id: "s3", type: "rectangle", x: 48, y: 14, width: 24, height: 2, fill: "solid", fill_colors: ["#202020FF"], border_width: 0 },
    { id: "q", type: "text", text: line, font: "tiny", color, x: 1, y: 10, align: "top_left", ...scroll },
  ];
  const t = (id: string, text: string, y: number, font: string) => ({
    id, type: "text", text: text || " ", font, color: "#FFFFFFFF", x: 1, y, align: "top_left", display: "back", width: BACK_W,
    scroll_rate: 1500, scroll_start_delay: 1500, scroll_repeat_delay: 2000,
  });
  const lines = q.result ? wrap(ascii(w[2]), 3) : [];
  const back: unknown[] = [
    t("b-word", `QUIZ : ${word}`, 0, "bold"),
    t("b-kind", `${ascii(w[1])} - score ${score}/${asked}`, 12, "tiny"),
    t("b-def0", q.result ? lines[0] : `1. ${q.options[0]}`, 20, "small"),
    t("b-def1", q.result ? lines[1] : `2. ${q.options[1]}`, 29, "small"),
    t("b-def2", q.result ? lines[2] : `3. ${q.options[2]}`, 38, "small"),
    t("b-def3", " ", 47, "small"),
    t("b-en", q.result ? "EN: " + q.options[q.answer] : "Quelle est la traduction ?", 59, "small"),
    t("b-when", q.result ? "OK: question suivante  Start: sortir" : "Molette: choisir  OK: valider", 73, "tiny"),
  ];
  queue(() => device.DisplayDraw({ application_name: APP, priority: 50, elements: [...front, ...back] } as never));
}

function startQuiz(): void {
  if (flipTimer !== null) clearTimeout(flipTimer);
  flipTimer = null;
  newQuestion();
}

function endQuiz(): void {
  quiz = null;
  queue(() => device.DisplayClear({ application_name: APP, element_ids: ["q"] } as never).catch(() => undefined));
  restartCycle();
}

function main(): void {
  cycle();

  const unbind = listen("input", (event) => {
    if (stopped) return;
    if (event.key === "back") {
      if (event.action !== "short") return;
      stopped = true;
      if (flipTimer !== null) clearTimeout(flipTimer);
      flipTimer = null;
      setTimeout(unbind, 0);
      return;
    }
    if (quiz) {
      const q = quiz;
      if (event.key === "encoder") {
        if (!q.result) {
          q.pick = (q.pick + event.delta + 3) % 3;
          drawQuiz();
        }
      } else if (event.action === "short" && event.key === "ok") {
        if (q.result) newQuestion();
        else {
          asked++;
          if (q.pick === q.answer) score++;
          q.result = q.pick === q.answer ? "ok" : "ko";
          drawQuiz();
        }
      } else if (event.action === "short" && event.key === "start") {
        endQuiz();
      }
      return;
    }
    if (event.key === "encoder") {
      offset += event.delta;
      restartCycle();
      return;
    }
    if (event.action === "long") {
      if (event.key === "ok") startQuiz();
      else if (event.key === "start") toggleFav();
      return;
    }
    if (event.action !== "short") return;
    if (event.key === "ok") {
      offset = 0;
      restartCycle();
    } else if (event.key === "start") {
      if (flipTimer !== null) clearTimeout(flipTimer);
      cycle(); // flips to the other language and restarts its timer
    }
  });
}

main();

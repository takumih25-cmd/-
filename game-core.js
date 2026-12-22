// ミニゲーム共通：学科データ・ポイント（ミッション）・サウンド・紙吹雪
import { saveUserProgress, getFormattedNow } from "./user-sync.js";

/* ---------- 学科（カードやブロックの色・絵文字・ひとこと） ---------- */
export const DEPTS = [
    { id: "PT", name: "理学療法学科", emoji: "🏃", color: "#38bdf8", dark: "#0284c7",
      blurbs: ["立つ・歩く・座るなどの「基本動作」の回復をサポートします", "運動療法などで、体の機能を取り戻す手助けをします"] },
    { id: "OT", name: "作業療法学科", emoji: "🎨", color: "#fb923c", dark: "#ea580c",
      blurbs: ["食事や着替えなど、その人らしい「生活の作業」を取り戻すお手伝いをします", "手芸や工作なども使って、心と体の回復を支えます"] },
    { id: "Ns", name: "看護学科", emoji: "🩺", color: "#f472b6", dark: "#db2777",
      blurbs: ["患者さんの健康を支える「看護」を学びます", "体温や血圧など、からだの状態を観察する力を身につけます"] },
    { id: "CW", name: "介護福祉学科", emoji: "🤝", color: "#4ade80", dark: "#16a34a",
      blurbs: ["高齢者や障がいのある方の生活を支える専門職をめざします", "食事・移動・入浴など、毎日の生活を安全に支える技術を学びます"] },
    { id: "IS", name: "情報システム学科", emoji: "💻", color: "#a78bfa", dark: "#7c3aed",
      blurbs: ["プログラミングやネットワークなど、ITの力で社会を支えます", "Webやシステムのつくり方を学びます"] }
];

/* ---------- ミッション（初めて達成したときだけポイントがもらえる） ---------- */
export const MISSION_PTS = [10, 20, 30];            // 3つのミッションのポイント

export const GAMES = [
    { id: "snake",    name: "学科ヘビ",        sub: "学科アイコンを食べて育てよう", emoji: "🐍", unit: "個", tiers: [5, 10, 20],  grad: ["#34d399", "#0d9488"] },
    { id: "simon",    name: "ひかりパターン",  sub: "光った順をおぼえてね",     emoji: "💡", unit: "回", tiers: [5, 8, 12], grad: ["#a78bfa", "#ec4899"] },
    { id: "breakout", name: "学科ブロック崩し", sub: "ブロックを全部こわそう", emoji: "🧱", unit: "個", tiers: [15, 30, 40], grad: ["#fbbf24", "#f97316"] }
];

export function getUser() {
    try {
        const json = localStorage.getItem("kcr_user");
        return json ? JSON.parse(json) : null;
    } catch (e) { return null; }
}

export const missionId = (gameId, need) => `${gameId}-${need}`;

export function doneMissions(user) {
    return new Set((user && user.gameMissions) || []);
}

/* ---------- ベストスコア（この端末に保存） ---------- */
const bestKey = id => `kcr_game_best_${id}`;
export function getBest(id) {
    try { return Number(localStorage.getItem(bestKey(id))) || 0; } catch (e) { return 0; }
}
export function setBest(id, score) {
    const old = getBest(id);
    if (score > old) {
        try { localStorage.setItem(bestKey(id), String(score)); } catch (e) { /* 保存できない環境 */ }
        return true;
    }
    return false;
}

/* ---------- スコアに応じたポイント加算 ---------- */
// 返り値：今回はじめて達成したミッション [{ need, pts }]
export async function awardMissions(game, score) {
    const user = getUser();
    if (!user) return [];
    const done = doneMissions(user);
    const earned = [];
    game.tiers.forEach((need, i) => {
        const id = missionId(game.id, need);
        if (score >= need && !done.has(id)) {
            done.add(id);
            earned.push({ need, pts: MISSION_PTS[i] });
        }
    });
    if (!earned.length) return [];

    const total = earned.reduce((s, m) => s + m.pts, 0);
    user.points = (user.points || 0) + total;
    user.gameMissions = Array.from(done);
    if (!user.history) user.history = [];
    earned.forEach(m => {
        user.history.unshift({
            title: `ミニゲーム・${game.name}（${m.need}${game.unit}達成）`,
            pts: m.pts,
            date: getFormattedNow()
        });
    });
    localStorage.setItem("kcr_user", JSON.stringify(user));
    await saveUserProgress(user);
    return earned;
}

/* ---------- サウンド ---------- */
let actx = null;
export const isMuted = () => localStorage.getItem("kcr_game_mute") === "1";
export function setMuted(v) { localStorage.setItem("kcr_game_mute", v ? "1" : "0"); }

export function beep(freq = 440, dur = 0.12, type = "sine", vol = 0.12) {
    if (isMuted()) return;
    try {
        actx = actx || new (window.AudioContext || window.webkitAudioContext)();
        if (actx.state === "suspended") actx.resume();
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = type; o.frequency.value = freq;
        g.gain.setValueAtTime(vol, actx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur);
        o.connect(g); g.connect(actx.destination);
        o.start(); o.stop(actx.currentTime + dur);
    } catch (e) { /* 音が出せない環境 */ }
}
export const sfx = {
    eat:   () => { beep(660, .08, "square", .07); setTimeout(() => beep(880, .1, "square", .07), 70); },
    hit:   () => beep(330, .06, "triangle", .12),
    block: () => beep(520 + Math.random() * 120, .07, "square", .06),
    lose:  () => { beep(300, .18, "sawtooth", .1); setTimeout(() => beep(200, .3, "sawtooth", .1), 160); },
    win:   () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, .16, "triangle", .12), i * 110))
};

/* ---------- 紙吹雪 ---------- */
export function confetti(n = 60) {
    const colors = ["#fbbf24", "#f472b6", "#38bdf8", "#4ade80", "#a78bfa", "#fb923c"];
    for (let i = 0; i < n; i++) {
        const c = document.createElement("i");
        c.className = "g-confetti";
        c.style.left = Math.random() * 100 + "vw";
        c.style.background = colors[i % colors.length];
        c.style.setProperty("--dx", (Math.random() * 160 - 80) + "px");
        c.style.setProperty("--rot", (Math.random() * 900 - 450) + "deg");
        c.style.animationDuration = (1.8 + Math.random() * 1.6) + "s";
        c.style.animationDelay = (Math.random() * .4) + "s";
        document.body.appendChild(c);
        setTimeout(() => c.remove(), 4000);
    }
}

export const rand = n => Math.floor(Math.random() * n);

// キャンバスをくっきり表示（高解像度ディスプレイ対応）
export function fitCanvas(canvas, cssW, cssH) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.style.width = cssW + "px";
    canvas.style.height = cssH + "px";
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
}
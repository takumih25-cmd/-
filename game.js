// ミニゲーム：メニュー画面と、ゲームの切り替え・結果表示
import { DEPTS, GAMES, MISSION_PTS, getUser, doneMissions, missionId, getBest, setBest,
         awardMissions, isMuted, setMuted, sfx, confetti, beep } from "./game-core.js";
import { createSnake } from "./game-snake.js";
import { createSimon } from "./game-simon.js";
import { createBreakout } from "./game-breakout.js";

const $ = id => document.getElementById(id);
const FACTORY = { snake: createSnake, simon: createSimon, breakout: createBreakout };

// ログインしていないときはログイン画面へ（他のページと同じ）
if (!getUser()) {
    location.replace("login.html");
}

let current = null;     // 今あそんでいるゲーム
let instance = null;    // そのゲームの操作オブジェクト

/* ---------- 上のバー ---------- */
function refreshPoints() {
    const u = getUser();
    $("gPtsNum").textContent = u ? (u.points || 0) : 0;
}
function refreshMute() { $("gMute").textContent = isMuted() ? "🔇" : "🔊"; }
$("gMute").addEventListener("click", () => {
    setMuted(!isMuted());
    refreshMute();
    if (!isMuted()) beep(660, .1, "triangle");
});

/* ---------- メニュー ---------- */
function renderMenu() {
    const user = getUser();
    const done = doneMissions(user);
    let total = 0;

    $("gCards").innerHTML = GAMES.map(g => {
        const pips = g.tiers.map((need, i) => {
            const ok = done.has(missionId(g.id, need));
            if (ok) total++;
            return `<li class="g-pip${ok ? " ok" : ""}"><span>${ok ? "✓" : ""}${need}${g.unit}</span><b>+${MISSION_PTS[i]}pt</b></li>`;
        }).join("");
        const best = getBest(g.id);
        return `
        <button type="button" class="g-card" data-game="${g.id}" style="--g1:${g.grad[0]};--g2:${g.grad[1]}">
            <span class="g-card-emoji">${g.emoji}</span>
            <span class="g-card-body">
                <strong>${g.name}</strong>
                <small>${g.sub}</small>
                <ul class="g-pips">${pips}</ul>
            </span>
            <span class="g-card-side">
                <small class="g-best">ベスト <b>${best}</b>${g.unit}</small>
                <i class="g-play-badge">▶ あそぶ</i>
            </span>
        </button>`;
    }).join("");

    $("gDoneNum").textContent = total;
    $("gRing").style.setProperty("--p", Math.round(total / 9 * 100));
    $("gDeptChips").innerHTML = DEPTS.map(d =>
        `<span class="g-chip" style="--c:${d.color}">${d.emoji} ${d.name}</span>`).join("");
    refreshPoints();
}

$("gCards").addEventListener("click", e => {
    const card = e.target.closest(".g-card");
    if (!card) return;
    beep(520, .08, "triangle");
    startGame(GAMES.find(g => g.id === card.dataset.game));
});

/* ---------- ミッションバー（いまのスコアと次の目標） ---------- */
function renderMissionBar(score) {
    const done = doneMissions(getUser());
    $("gMissionBar").innerHTML = current.tiers.map((need, i) => {
        const ok = done.has(missionId(current.id, need)) || score >= need;
        const earned = done.has(missionId(current.id, need));
        return `<span class="g-mchip${ok ? " ok" : ""}">${ok ? "✓ " : ""}${need}${current.unit}<b>${earned ? "取得済み" : "+" + MISSION_PTS[i] + "pt"}</b></span>`;
    }).join("");
}

/* ---------- ゲーム開始・終了 ---------- */
function startGame(game) {
    stopGame();
    current = game;
    $("gMenu").style.display = "none";
    $("gPlay").style.display = "";
    $("gTitle").textContent = game.name;
    $("gBackText").textContent = "メニュー";
    $("gResult").style.display = "none";
    renderMissionBar(0);
    $("gStage").innerHTML = "";
    window.scrollTo(0, 0);
    instance = FACTORY[game.id]($("gStage"), {
        onProgress: renderMissionBar,
        onEnd: finishGame
    });
}

function stopGame() {
    if (instance && instance.destroy) instance.destroy();
    instance = null;
    $("gStage").innerHTML = "";
}

function backToMenu() {
    stopGame();
    current = null;
    $("gResult").style.display = "none";
    $("gPlay").style.display = "none";
    $("gMenu").style.display = "";
    $("gTitle").textContent = "ミニゲーム";
    $("gBackText").textContent = "ホーム";
    renderMenu();
}

// ゲームの戻るボタン：ゲーム中はメニューへ、メニューではホームへ
$("gBack").addEventListener("click", e => {
    if (current) { e.preventDefault(); backToMenu(); }
});
$("gToMenu").addEventListener("click", backToMenu);
$("gAgain").addEventListener("click", () => startGame(current));

async function finishGame(score, note) {
    const game = current;
    if (!game) return;
    const isBest = setBest(game.id, score);
    const earned = await awardMissions(game, score);
    refreshPoints();
    renderMissionBar(score);

    const gain = earned.reduce((s, m) => s + m.pts, 0);
    $("gResEmoji").textContent = gain ? "🎉" : (note && note.clear ? "🏆" : "👏");
    $("gResTitle").textContent = (note && note.clear) ? "ぜんぶクリア！すごい！" : (gain ? "ミッション達成！" : "おつかれさま！");
    $("gResScore").textContent = score;
    $("gResUnit").textContent = game.unit;
    $("gResBest").textContent = isBest && score > 0 ? "🎊 ベスト記録を更新！" : `ベスト：${getBest(game.id)}${game.unit}`;

    const done = doneMissions(getUser());
    $("gResMissions").innerHTML = game.tiers.map((need, i) => {
        const justNow = earned.some(m => m.need === need);
        const had = done.has(missionId(game.id, need));
        const reached = score >= need;
        const cls = justNow ? "new" : (had ? "had" : "");
        const mark = justNow ? "🎁" : (had ? "✓" : "・");
        const right = justNow ? `+${MISSION_PTS[i]}pt ゲット！` : (had ? "取得済み" : `あと${need - score}${game.unit}`);
        return `<li class="${cls}"><span>${mark} ${need}${game.unit}</span><b>${reached && !justNow && !had ? "" : right}</b></li>`;
    }).join("");
    $("gResGain").textContent = gain ? `合計 +${gain}pt をもらいました！` : "";
    $("gResult").style.display = "grid";

    if (gain || (note && note.clear)) { confetti(gain ? 70 : 50); sfx.win(); }
}

renderMenu();
refreshMute();

// 動作確認用（URLに ?debug を付けたときだけ使える）
if (location.search.includes("debug")) window.__game = { startGame, GAMES, get instance() { return instance; } };
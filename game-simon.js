// ひかりパターン：光った順番を覚えて、同じ順にタップ
import { DEPTS, beep, sfx, rand } from "./game-core.js";

const TONES = [330, 392, 440, 523, 587];

export function createSimon(stage, hooks) {
    stage.innerHTML = `
        <div class="sm-panel">
            <div class="sm-status">
                <div class="sm-round"><span>クリアした回数</span><b id="smScore">0</b></div>
                <div class="sm-msg" id="smMsg">スタートを押してね</div>
            </div>
            <div class="sm-pads" id="smPads">
                ${DEPTS.map((d, i) => `
                <button type="button" class="sm-pad" data-i="${i}" style="--c:${d.color};--d:${d.dark}" aria-label="${d.name}" disabled>
                    <span class="sm-emoji">${d.emoji}</span>
                    <span class="sm-name">${d.name.replace("学科", "")}</span>
                </button>`).join("")}
            </div>
            <div class="sm-dots" id="smDots"></div>
            <button type="button" class="g-btn g-btn-main sm-go" id="smGo">スタート！</button>
        </div>`;

    const $ = s => stage.querySelector(s);
    const pads = [...stage.querySelectorAll(".sm-pad")];
    let seq = [], idx = 0, score = 0, phase = "idle", timers = [], destroyed = false;

    const later = (fn, ms) => { const t = setTimeout(() => { if (!destroyed) fn(); }, ms); timers.push(t); };
    const setMsg = (t, cls = "") => { const m = $("#smMsg"); m.textContent = t; m.className = "sm-msg " + cls; };

    function light(i, ms = 380) {
        const p = pads[i];
        p.classList.add("lit");
        beep(TONES[i], ms / 1000 * .9, "triangle", .16);
        later(() => p.classList.remove("lit"), ms);
    }

    function setPads(enabled) { pads.forEach(p => { p.disabled = !enabled; }); }

    function drawDots() {
        $("#smDots").innerHTML = seq.map((s, i) =>
            `<i class="${i < idx && phase === "input" ? "done" : ""}"></i>`).join("");
    }

    function nextRound() {
        seq.push(rand(DEPTS.length));
        idx = 0;
        phase = "show";
        setPads(false);
        setMsg("みてて…！", "watch");
        drawDots();
        const on = Math.max(240, 480 - seq.length * 16);
        const gap = Math.max(140, 220 - seq.length * 6);
        seq.forEach((s, k) => later(() => light(s, on), 700 + k * (on + gap)));
        later(() => {
            phase = "input";
            setPads(true);
            setMsg("あなたの番！", "go");
            drawDots();
        }, 700 + seq.length * (on + gap));
    }

    function start() {
        seq = []; score = 0; idx = 0;
        $("#smScore").textContent = 0;
        $("#smGo").style.display = "none";
        hooks.onProgress(0);
        nextRound();
    }

    function press(i) {
        if (phase !== "input") return;
        light(i, 260);
        if (i === seq[idx]) {
            idx++;
            drawDots();
            if (idx === seq.length) {
                phase = "wait";
                setPads(false);
                score++;
                $("#smScore").textContent = score;
                hooks.onProgress(score);
                setMsg(["ナイス！", "いいね！", "その調子！", "すごい！"][rand(4)], "ok");
                later(() => sfx.eat(), 300);
                later(nextRound, 1000);
            }
        } else {
            phase = "over";
            setPads(false);
            pads[i].classList.add("wrong");
            sfx.lose();
            setMsg("おしい！", "ng");
            later(() => hooks.onEnd(score), 900);
        }
    }

    stage.querySelector("#smPads").addEventListener("pointerdown", e => {
        const b = e.target.closest(".sm-pad");
        if (b && !b.disabled) { e.preventDefault(); press(Number(b.dataset.i)); }
    });
    // キーボード（1〜5）でも遊べる
    function onKey(e) {
        const n = Number(e.key);
        if (n >= 1 && n <= 5) press(n - 1);
    }
    document.addEventListener("keydown", onKey);
    $("#smGo").addEventListener("click", start);

    return {
        destroy() {
            destroyed = true;
            timers.forEach(clearTimeout);
            document.removeEventListener("keydown", onKey);
        },
        debug: () => ({ get seq() { return seq; }, get phase() { return phase; }, press, start })
    };
}
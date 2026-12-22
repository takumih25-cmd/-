// 学科ブロック崩し：ボールで学科ブロックを全部こわせ！
import { DEPTS, sfx, fitCanvas } from "./game-core.js";

const W = 360, H = 480;                 // ゲームの中の広さ（画面に合わせて拡大縮小）
const COLS = 8, ROWS = 5;
const LIVES = 1;                        // 1回ミスしたら最初から

export function createBreakout(stage, hooks) {
    stage.innerHTML = `
        <div class="bo-top">
            <div class="bo-stat"><span>こわした数</span><b id="boScore">0</b><small>/ ${COLS * ROWS}</small></div>
            <div class="bo-lives" id="boLives"></div>
            <button type="button" class="g-icon-btn bo-pause" id="boPause" aria-label="一時停止">⏸</button>
        </div>
        <div class="bo-board" id="boBoard">
            <canvas class="g-canvas" id="boCanvas"></canvas>
            <div class="sn-pop" id="boPop"></div>
            <div class="g-start" id="boStart">
                <div class="g-start-emoji">🧱</div>
                <h3>学科ブロック崩し</h3>
                <p>指（マウス）でバーを動かして、ボールを打ち返そう！<br>画面をタップでボールを発射。<br><b>1回でも落とすと最初からやり直し！</b></p>
                <button type="button" class="g-btn g-btn-main" id="boGo">スタート！</button>
            </div>
            <div class="g-start bo-paused" id="boPaused" style="display:none;">
                <div class="g-start-emoji">⏸</div>
                <h3>一時停止中</h3>
                <button type="button" class="g-btn g-btn-main" id="boResume">つづける</button>
            </div>
        </div>
        <p class="g-hint" id="boHint">横の列ごとに、学科のブロックが並んでいるよ</p>`;

    const $ = s => stage.querySelector(s);
    const canvas = $("#boCanvas"), board = $("#boBoard");
    let ctx, scale = 1;

    // ブロック配置
    const MX = 12, TOP = 54, GAP = 4;
    const BW = (W - MX * 2 - GAP * (COLS - 1)) / COLS, BH = 22;

    let blocks, paddle, ball, lives, score, running, launched, paused, over, destroyed = false;
    let rowLeft, fx, raf, last, popTimer;

    function layout() {
        const maxW = Math.min(stage.clientWidth || 360, 640);
        const maxH = Math.max(window.innerHeight - 230, 300);
        const w = Math.floor(Math.min(maxW, maxH * (W / H)));
        const h = Math.floor(w * (H / W));
        scale = w / W;
        board.style.width = w + "px";
        ctx = fitCanvas(canvas, w, h);
        ctx.scale(scale, scale);
        render();
    }

    function reset() {
        blocks = [];
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
            blocks.push({ x: MX + c * (BW + GAP), y: TOP + r * (BH + GAP), r, alive: true });
        }
        rowLeft = Array(ROWS).fill(COLS);
        paddle = { w: 78, h: 12, x: W / 2 - 39, y: H - 44 };
        lives = LIVES; score = 0; fx = [];
        over = false; paused = false;
        stick();
        drawLives();
        $("#boScore").textContent = 0;
        hooks.onProgress(0);
    }

    function stick() {                   // ボールをバーにのせる
        launched = false;
        ball = { x: paddle.x + paddle.w / 2, y: paddle.y - 8, r: 7, vx: 0, vy: 0, speed: 330 + Math.min(score, 40) * 3 };
    }

    function drawLives() {
        $("#boLives").innerHTML = `<span class="bo-rule">⚠️ ミスしたら最初から！</span>`;
    }

    function launch() {
        if (!running || launched || paused) return;
        launched = true;
        const a = (-90 + (Math.random() * 40 - 20)) * Math.PI / 180;
        ball.vx = Math.cos(a) * ball.speed;
        ball.vy = Math.sin(a) * ball.speed;
    }

    /* ---------- 1フレーム進める ---------- */
    function step(dt) {
        if (!launched) {
            ball.x = paddle.x + paddle.w / 2; ball.y = paddle.y - ball.r - 1;
            return;
        }
        ball.x += ball.vx * dt; ball.y += ball.vy * dt;

        if (ball.x < ball.r) { ball.x = ball.r; ball.vx = Math.abs(ball.vx); sfx.hit(); }
        if (ball.x > W - ball.r) { ball.x = W - ball.r; ball.vx = -Math.abs(ball.vx); sfx.hit(); }
        if (ball.y < ball.r) { ball.y = ball.r; ball.vy = Math.abs(ball.vy); sfx.hit(); }

        // バー
        if (ball.vy > 0 && ball.y + ball.r >= paddle.y && ball.y - ball.r <= paddle.y + paddle.h
            && ball.x >= paddle.x - ball.r && ball.x <= paddle.x + paddle.w + ball.r) {
            const k = ((ball.x - paddle.x) / paddle.w) * 2 - 1;          // -1(左) 〜 1(右)
            const ang = (-90 + k * 62) * Math.PI / 180;
            ball.vx = Math.cos(ang) * ball.speed; ball.vy = Math.sin(ang) * ball.speed;
            ball.y = paddle.y - ball.r;
            sfx.hit();
        }

        // ブロック
        for (const b of blocks) {
            if (!b.alive) continue;
            if (ball.x + ball.r < b.x || ball.x - ball.r > b.x + BW || ball.y + ball.r < b.y || ball.y - ball.r > b.y + BH) continue;
            b.alive = false;
            const ox = Math.min(ball.x + ball.r - b.x, b.x + BW - (ball.x - ball.r));
            const oy = Math.min(ball.y + ball.r - b.y, b.y + BH - (ball.y - ball.r));
            if (ox < oy) ball.vx = -ball.vx; else ball.vy = -ball.vy;
            score++;
            rowLeft[b.r]--;
            sfx.block();
            burst(b);
            $("#boScore").textContent = score;
            hooks.onProgress(score);
            const sp = Math.min(330 + score * 3, 450);                   // 少しずつ速く
            const cur = Math.hypot(ball.vx, ball.vy);
            ball.speed = sp; ball.vx *= sp / cur; ball.vy *= sp / cur;
            if (rowLeft[b.r] === 0) popRow(b.r);
            if (score >= ROWS * COLS) return finish(true);
            break;
        }

        // 落ちた
        if (ball.y - ball.r > H) {
            lives--;
            sfx.lose();
            drawLives();
            if (lives <= 0) return finish(false);
            stick();
        }
    }

    function burst(b) {
        const c = DEPTS[b.r].color;
        for (let i = 0; i < 6; i++) fx.push({ x: b.x + BW / 2, y: b.y + BH / 2, vx: (Math.random() - .5) * 220, vy: (Math.random() - .8) * 200, life: 1, c });
    }

    function popRow(r) {
        const d = DEPTS[r];
        const pop = $("#boPop");
        pop.innerHTML = `<span style="background:${d.color}">${d.emoji} ${d.name} ぜんぶこわした！</span>`;
        pop.classList.remove("show"); void pop.offsetWidth; pop.classList.add("show");
        $("#boHint").innerHTML = `<b style="color:${d.dark}">${d.emoji} ${d.name}</b>　${d.blurbs[0]}`;
        clearTimeout(popTimer);
        popTimer = setTimeout(() => pop.classList.remove("show"), 1400);
        sfx.eat();
    }

    function finish(clear) {
        running = false; over = true;
        if (clear) sfx.win();
        setTimeout(() => { if (!destroyed) hooks.onEnd(score, { clear }); }, clear ? 900 : 700);
    }

    /* ---------- 描画 ---------- */
    function rr(x, y, w, h, r) {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }

    function render() {
        if (!ctx) return;
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, "#1e1b4b"); g.addColorStop(1, "#312e81");
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        // 星のような背景の点
        ctx.fillStyle = "rgba(255,255,255,.08)";
        for (let i = 0; i < 24; i++) { ctx.beginPath(); ctx.arc((i * 83) % W, (i * 157) % H, 1.6, 0, Math.PI * 2); ctx.fill(); }

        if (!blocks) return;
        blocks.forEach(b => {
            if (!b.alive) return;
            const d = DEPTS[b.r];
            ctx.fillStyle = d.color;
            rr(b.x, b.y, BW, BH, 6); ctx.fill();
            ctx.fillStyle = "rgba(255,255,255,.28)";
            rr(b.x + 2, b.y + 2, BW - 4, BH * .38, 4); ctx.fill();
            ctx.fillStyle = "rgba(255,255,255,.85)";
            ctx.beginPath(); ctx.arc(b.x + BW / 2, b.y + BH / 2 + 1, 8.5, 0, Math.PI * 2); ctx.fill();
            ctx.font = "13px \"Apple Color Emoji\",\"Segoe UI Emoji\",sans-serif";
            ctx.textAlign = "center"; ctx.textBaseline = "middle";
            ctx.fillText(d.emoji, b.x + BW / 2, b.y + BH / 2 + 1);
        });

        // バー
        const pg = ctx.createLinearGradient(0, paddle.y, 0, paddle.y + paddle.h);
        pg.addColorStop(0, "#fde68a"); pg.addColorStop(1, "#f59e0b");
        ctx.fillStyle = pg; rr(paddle.x, paddle.y, paddle.w, paddle.h, 6); ctx.fill();

        // ボール
        ctx.shadowColor = "#fff"; ctx.shadowBlur = 12;
        ctx.fillStyle = "#fff";
        ctx.beginPath(); ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;

        fx.forEach(p => {
            ctx.globalAlpha = Math.max(p.life, 0);
            ctx.fillStyle = p.c;
            ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
        });
        ctx.globalAlpha = 1;

        if (running && !launched && !paused) {
            ctx.fillStyle = "rgba(255,255,255,.85)";
            ctx.font = "bold 15px sans-serif"; ctx.textAlign = "center";
            ctx.fillText("タップで発射！", W / 2, H - 90);
        }
    }

    function loop(ts) {
        if (destroyed) return;
        const dt = Math.min((ts - (last || ts)) / 1000, 0.033);
        last = ts;
        if (running && !paused) step(dt);
        fx.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 520 * dt; p.life -= dt * 2.2; });
        fx = fx.filter(p => p.life > 0);
        render();
        raf = requestAnimationFrame(loop);
    }

    /* ---------- 操作 ---------- */
    function moveTo(clientX) {
        const rect = canvas.getBoundingClientRect();
        const x = (clientX - rect.left) / scale;
        paddle.x = Math.max(0, Math.min(W - paddle.w, x - paddle.w / 2));
    }
    canvas.addEventListener("pointermove", e => { if (running && !paused) moveTo(e.clientX); });
    canvas.addEventListener("pointerdown", e => {
        if (!running || paused) return;
        moveTo(e.clientX);
        if (!launched) launch();
    });
    canvas.addEventListener("touchmove", e => { if (e.cancelable) e.preventDefault(); }, { passive: false });

    const keys = {};
    function onKeyDown(e) {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") { keys[e.key] = true; e.preventDefault(); }
        if (e.key === " ") { e.preventDefault(); launch(); }
    }
    function onKeyUp(e) { keys[e.key] = false; }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);
    const keyTimer = setInterval(() => {
        if (!running || paused) return;
        if (keys.ArrowLeft) paddle.x = Math.max(0, paddle.x - 7);
        if (keys.ArrowRight) paddle.x = Math.min(W - paddle.w, paddle.x + 7);
    }, 16);

    function setPause(p) {
        if (!running) return;
        paused = p;
        $("#boPaused").style.display = p ? "" : "none";
        $("#boPause").textContent = p ? "▶" : "⏸";
    }
    $("#boPause").addEventListener("click", () => setPause(!paused));
    $("#boResume").addEventListener("click", () => setPause(false));
    const onHide = () => { if (document.hidden) setPause(true); };
    document.addEventListener("visibilitychange", onHide);

    $("#boGo").addEventListener("click", () => {
        $("#boStart").style.display = "none";
        reset();
        running = true;
    });
    window.addEventListener("resize", layout);

    reset();
    running = false;
    layout();
    raf = requestAnimationFrame(loop);

    return {
        destroy() {
            destroyed = true; running = false;
            cancelAnimationFrame(raf); clearInterval(keyTimer); clearTimeout(popTimer);
            document.removeEventListener("keydown", onKeyDown);
            document.removeEventListener("keyup", onKeyUp);
            document.removeEventListener("visibilitychange", onHide);
            window.removeEventListener("resize", layout);
        },
        debug: () => ({ get ball() { return ball; }, get paddle() { return paddle; }, get score() { return score; }, get blocks() { return blocks; }, launch, step, get running() { return running; } })
    };
}
// 学科ヘビ：学科のアイコンを食べて育てよう
import { DEPTS, sfx, fitCanvas, rand } from "./game-core.js";

const N = 15;                       // 15 x 15 マス

export function createSnake(stage, hooks) {
    stage.innerHTML = `
        <div class="sn-board">
            <canvas class="g-canvas" id="snCanvas"></canvas>
            <div class="sn-pop" id="snPop"></div>
            <div class="g-start" id="snStart">
                <div class="g-start-emoji">🐍</div>
                <h3>学科ヘビ</h3>
                <p>画面をスワイプ（またはキー・ボタン）でヘビを動かして、<br>学科のアイコンを食べよう！<br>壁や自分にぶつかるとおしまい。</p>
                <button type="button" class="g-btn g-btn-main" id="snGo">スタート！</button>
            </div>
        </div>
        <div class="sn-info">
            <div class="sn-score"><span>食べた数</span><b id="snScore">0</b></div>
            <div class="sn-chips" id="snChips"></div>
        </div>
        <p class="g-hint" id="snHint">食べると、その学科のことが少し分かるよ</p>
        <div class="sn-pad" id="snPad">
            <button type="button" data-d="up" aria-label="上">▲</button>
            <button type="button" data-d="left" aria-label="左">◀</button>
            <button type="button" data-d="down" aria-label="下">▼</button>
            <button type="button" data-d="right" aria-label="右">▶</button>
        </div>`;

    const canvas = stage.querySelector("#snCanvas");
    const wrap = stage.querySelector(".sn-board");
    let ctx, size, cell;

    function layout() {
        const maxW = Math.min(stage.clientWidth || 360, 720);
        const maxH = Math.max(window.innerHeight - 260, 260);
        size = Math.floor(Math.min(maxW, maxH + 60));
        cell = size / N;
        wrap.style.width = size + "px";
        ctx = fitCanvas(canvas, size, size);
        draw();
    }

    /* ---------- 状態 ---------- */
    let snake, dir, queue, food, eaten, score, timer, running, over, speed, destroyed = false;
    let counts, popTimer, fx;

    function reset() {
        snake = [{ x: 4, y: 7 }, { x: 3, y: 7 }, { x: 2, y: 7 }];
        dir = { x: 1, y: 0 };
        queue = [];
        score = 0;
        speed = 170;
        counts = DEPTS.map(() => 0);
        fx = [];
        placeFood();
        updateInfo();
        hooks.onProgress(0);
    }

    function placeFood() {
        let p;
        do { p = { x: rand(N), y: rand(N), dept: rand(DEPTS.length) }; }
        while (snake.some(s => s.x === p.x && s.y === p.y));
        food = p;
    }

    function updateInfo() {
        stage.querySelector("#snScore").textContent = score;
        stage.querySelector("#snChips").innerHTML = DEPTS.map((d, i) =>
            `<span class="sn-chip${counts[i] ? " on" : ""}" style="--c:${d.color}">${d.emoji}${counts[i] ? `<b>${counts[i]}</b>` : ""}</span>`).join("");
    }

    /* ---------- 進行 ---------- */
    function setDir(d) {
        const last = queue.length ? queue[queue.length - 1] : dir;
        if (d.x === -last.x && d.y === -last.y) return;     // 逆走はできない
        if (d.x === last.x && d.y === last.y) return;
        if (queue.length < 2) queue.push(d);
    }

    function tick() {
        if (!running) return;
        if (queue.length) dir = queue.shift();
        const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
        const hitWall = head.x < 0 || head.y < 0 || head.x >= N || head.y >= N;
        const hitSelf = snake.slice(0, -1).some(s => s.x === head.x && s.y === head.y);
        if (hitWall || hitSelf) { return gameOver(); }

        snake.unshift(head);
        if (head.x === food.x && head.y === food.y) {
            score++;
            counts[food.dept]++;
            sfx.eat();
            showPop(food);
            addBurst(food);
            hooks.onProgress(score);
            speed = Math.max(85, 170 - score * 4);
            placeFood();
            updateInfo();
        } else {
            snake.pop();
        }
        draw();
        timer = setTimeout(tick, speed);
    }

    function showPop(f) {
        const d = DEPTS[f.dept];
        const blurb = d.blurbs[(counts[f.dept] - 1) % d.blurbs.length];
        const pop = stage.querySelector("#snPop");
        pop.innerHTML = `<span style="background:${d.color}">${d.emoji} ${d.name}</span>`;
        pop.classList.remove("show"); void pop.offsetWidth; pop.classList.add("show");
        stage.querySelector("#snHint").innerHTML = `<b style="color:${d.dark}">${d.emoji} ${d.name}</b>　${blurb}`;
        clearTimeout(popTimer);
        popTimer = setTimeout(() => pop.classList.remove("show"), 1100);
    }

    function addBurst(f) {
        for (let i = 0; i < 8; i++) {
            const a = (Math.PI * 2 * i) / 8;
            fx.push({ x: (f.x + .5) * cell, y: (f.y + .5) * cell, vx: Math.cos(a) * 2.2, vy: Math.sin(a) * 2.2, life: 1, c: DEPTS[f.dept].color });
        }
    }

    function gameOver() {
        running = false; over = true;
        sfx.lose();
        draw(true);
        wrap.classList.add("shake");
        setTimeout(() => wrap.classList.remove("shake"), 400);
        setTimeout(() => { if (!destroyed) hooks.onEnd(score); }, 700);
    }

    function start() {
        reset();
        stage.querySelector("#snStart").style.display = "none";
        stage.querySelector("#snHint").textContent = "食べると、その学科のことが少し分かるよ";
        running = true; over = false;
        draw();
        clearTimeout(timer);
        timer = setTimeout(tick, speed);
        loopFx();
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

    function draw(dead) {
        if (!ctx) return;
        // 市松模様
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            ctx.fillStyle = (x + y) % 2 ? "#ecfdf5" : "#d1fae5";
            ctx.fillRect(x * cell, y * cell, cell + .5, cell + .5);
        }
        if (!snake) return;

        // エサ（やさしく脈打つ）
        if (food) {
            const d = DEPTS[food.dept];
            const t = Date.now() / 300;
            const pulse = 1 + Math.sin(t) * .06;
            const cx = (food.x + .5) * cell, cy = (food.y + .5) * cell;
            ctx.fillStyle = "#fff";
            ctx.beginPath(); ctx.arc(cx, cy, cell * .46 * pulse, 0, Math.PI * 2); ctx.fill();
            ctx.lineWidth = 3; ctx.strokeStyle = d.color; ctx.stroke();
            ctx.font = `${Math.floor(cell * .78 * pulse)}px "Apple Color Emoji","Segoe UI Emoji",sans-serif`;
            ctx.textAlign = "center"; ctx.textBaseline = "middle";
            ctx.fillText(d.emoji, cx, cy + cell * .04);
        }

        // ヘビ（しっぽほど薄い）
        for (let i = snake.length - 1; i >= 0; i--) {
            const s = snake[i];
            const k = 1 - (i / Math.max(snake.length, 8)) * .55;
            const pad = cell * (i === 0 ? .06 : .12);
            ctx.fillStyle = dead ? "#94a3b8" : `rgba(13,148,136,${k})`;
            rr(s.x * cell + pad, s.y * cell + pad, cell - pad * 2, cell - pad * 2, cell * .3);
            ctx.fill();
        }
        // 顔（進む向きに合わせて目の位置を決める）
        const h = snake[0];
        const hx = (h.x + .5) * cell + dir.x * cell * .1, hy = (h.y + .5) * cell + dir.y * cell * .1;
        const px = -dir.y, py = dir.x;
        [1, -1].forEach(sgn => {
            const ex = hx + px * sgn * cell * .2, ey = hy + py * sgn * cell * .2;
            ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(ex, ey, cell * .13, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "#0f172a"; ctx.beginPath(); ctx.arc(ex + dir.x * cell * .04, ey + dir.y * cell * .04, cell * .065, 0, Math.PI * 2); ctx.fill();
        });

        // 食べたときのきらきら
        fx.forEach(p => {
            ctx.globalAlpha = Math.max(p.life, 0);
            ctx.fillStyle = p.c;
            ctx.beginPath(); ctx.arc(p.x, p.y, cell * .1, 0, Math.PI * 2); ctx.fill();
        });
        ctx.globalAlpha = 1;
    }

    let raf;
    function loopFx() {
        cancelAnimationFrame(raf);
        const step = () => {
            if (destroyed) return;
            fx.forEach(p => { p.x += p.vx; p.y += p.vy; p.life -= .05; });
            fx = fx.filter(p => p.life > 0);
            draw(over);
            if (running || fx.length) raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
    }

    /* ---------- 操作 ---------- */
    const DIRS = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
    const KEYS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", w: "up", s: "down", a: "left", d: "right" };

    function onKey(e) {
        const k = KEYS[e.key];
        if (!k) return;
        e.preventDefault();
        if (running) setDir(DIRS[k]);
    }
    document.addEventListener("keydown", onKey);

    stage.querySelector("#snPad").addEventListener("pointerdown", e => {
        const b = e.target.closest("button");
        if (b && running) { e.preventDefault(); setDir(DIRS[b.dataset.d]); }
    });

    let t0 = null;
    canvas.addEventListener("touchstart", e => { t0 = e.touches[0]; }, { passive: true });
    canvas.addEventListener("touchmove", e => {
        if (e.cancelable) e.preventDefault();
        if (!t0 || !running) return;
        const t = e.touches[0];
        const dx = t.clientX - t0.clientX, dy = t.clientY - t0.clientY;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
        setDir(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? DIRS.right : DIRS.left) : (dy > 0 ? DIRS.down : DIRS.up));
        t0 = t;
    }, { passive: false });

    stage.querySelector("#snGo").addEventListener("click", start);
    window.addEventListener("resize", layout);

    reset();
    layout();

    return {
        destroy() {
            destroyed = true; running = false;
            clearTimeout(timer); clearTimeout(popTimer); cancelAnimationFrame(raf);
            document.removeEventListener("keydown", onKey);
            window.removeEventListener("resize", layout);
        },
        debug: () => ({ snake, food, score, dir, start, tick, setDir: d => setDir(DIRS[d]), get running() { return running; } })
    };
}
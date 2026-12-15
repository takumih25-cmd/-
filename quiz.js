import { db } from "./firebase-config.js";
import { collection, getDocs } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { saveUserProgress, escapeHtml as esc, getFormattedNow } from "./user-sync.js";
import { QUIZ_DEPTS } from "./depts.js";

const DEPT_STORAGE_KEY = 'kcr_quiz_dept';
const QUIZ_POINTS = 10;   // 1問正解したときのポイント

let allQuizzes = [];       // すべての学科の問題
let quizzes = [];          // 今選んでいる学科の問題
let currentDept = QUIZ_DEPTS[0];
let currentQuizIndex = 0;
let score = 0;             // 今回の正解数
let answeredCount = 0;     // 今回答えた問題数
let earnedPts = 0;         // まだ加算していない獲得ポイント
let repeatCount = 0;       // すでにポイント獲得済みの問題で正解した数
let newlyAnswered = [];    // 今回はじめてポイントを獲得した問題ID（まだ保存前）
let busy = false;          // ポイント保存中

function getSavedUser() {
    try {
        const json = localStorage.getItem('kcr_user');
        return json ? JSON.parse(json) : null;
    } catch (e) {
        return null;
    }
}

function deptOf(q) {
    return q.dept || QUIZ_DEPTS[0];   // 学科が未設定の古い問題は「学院全般」
}

async function loadQuizzes() {
    try {
        const snap = await getDocs(collection(db, 'quizzes'));
        const list = snap.docs.map(d => d.data()).sort((a, b) => (a.order || 0) - (b.order || 0));
        localStorage.setItem('kcr_quizzes', JSON.stringify(list));
        return list;
    } catch (err) {
        console.error("クイズ取得エラー:", err);
        // 取得できないときは、前回保存したデータを使う
        try {
            return JSON.parse(localStorage.getItem('kcr_quizzes') || '[]');
        } catch (e) {
            return [];
        }
    }
}

/* ---------- 学科プルダウン ---------- */
function getDeptList() {
    // 決まった学科のあとに、管理画面で別の名前が使われていれば追加する
    const list = [...QUIZ_DEPTS];
    allQuizzes.forEach(q => {
        const d = deptOf(q);
        if (!list.includes(d)) list.push(d);
    });
    return list;
}

function buildDeptSelect() {
    const sel = document.getElementById('quizDeptSelect');
    if (!sel) return;

    sel.innerHTML = getDeptList().map(d => {
        const n = allQuizzes.filter(q => deptOf(q) === d).length;
        return `<option value="${esc(d)}">${esc(d)}（${n}問）</option>`;
    }).join('');
    sel.value = currentDept;
}

// 最初に開く学科：前回選んだ学科 → 登録した志望学科 → 学院全般
function pickInitialDept() {
    const list = getDeptList();
    let saved = null;
    try { saved = localStorage.getItem(DEPT_STORAGE_KEY); } catch (e) { /* 保存できない環境 */ }
    if (saved && list.includes(saved)) return saved;

    const user = getSavedUser();
    const userDept = user && (user.dept || user.department);
    if (userDept) {
        const hit = list.find(d => d === userDept || (d !== QUIZ_DEPTS[0] && userDept.includes(d.replace('学科', ''))));
        if (hit) return hit;
    }
    return QUIZ_DEPTS[0];
}

/* ---------- ポイント加算（今たまっている分を保存） ---------- */
async function commitProgress() {
    if (earnedPts <= 0) return;

    const user = getSavedUser();
    if (!user) return;

    const pts = earnedPts;
    const ids = newlyAnswered.slice();
    const title = `学科クイズ・${currentDept}（${score}/${answeredCount}問正解）`;

    // 二重に加算しないよう、先に空にしておく
    earnedPts = 0;
    newlyAnswered = [];

    user.points = (user.points || 0) + pts;
    if (!user.history) user.history = [];
    user.history.unshift({ title, pts, date: getFormattedNow() });

    const answered = new Set(user.answeredQuizzes || []);
    ids.forEach(id => answered.add(id));
    user.answeredQuizzes = Array.from(answered);

    localStorage.setItem('kcr_user', JSON.stringify(user));

    // Firestore（users/{email}）にも反映
    await saveUserProgress(user);
}

/* ---------- 学科を開始 ---------- */
function startDept(dept) {
    currentDept = dept;
    try { localStorage.setItem(DEPT_STORAGE_KEY, dept); } catch (e) { /* 保存できない環境 */ }

    quizzes = allQuizzes.filter(q => deptOf(q) === dept);
    currentQuizIndex = 0;
    score = 0;
    answeredCount = 0;
    repeatCount = 0;

    document.getElementById('quizResultArea').style.display = 'none';
    document.getElementById('quizMainArea').style.display = 'block';
    document.getElementById('quizProgressFill').style.width = '0%';

    if (quizzes.length === 0) {
        document.getElementById('quizNumLabel').textContent = dept;
        document.getElementById('quizQuestionText').textContent = "この学科のクイズは準備中です。上のメニューから別の学科を選んでください。";
        document.getElementById('quizOptionsList').innerHTML = "";
        document.getElementById('quizExplanationBox').classList.remove('active');
        document.getElementById('btnNextQuiz').style.display = 'none';
        return;
    }

    showQuestion(0);
}

function showQuestion(index) {
    if (index >= quizzes.length) {
        showResult();
        return;
    }

    const q = quizzes[index];
    document.getElementById('quizNumLabel').textContent = `${currentDept}　第 ${index + 1} 問 / 全 ${quizzes.length} 問`;
    document.getElementById('quizQuestionText').textContent = q.question;
    document.getElementById('quizExplanationBox').classList.remove('active');
    document.getElementById('btnNextQuiz').style.display = 'none';

    // プログレスバー更新
    const progressPercent = (index / quizzes.length) * 100;
    document.getElementById('quizProgressFill').style.width = `${progressPercent}%`;

    const container = document.getElementById('quizOptionsList');
    container.innerHTML = q.options.map((opt, i) => `
        <button class="quiz-option-btn" onclick="selectAnswer(${i})">
            <span>${String.fromCharCode(65 + i)}. ${esc(opt)}</span>
            <i class="fa-regular fa-circle"></i>
        </button>
    `).join('');
}

window.selectAnswer = function (selectedIndex) {
    const q = quizzes[currentQuizIndex];
    const answerIndex = Number(q.answer);
    const buttons = document.querySelectorAll('.quiz-option-btn');

    buttons.forEach(btn => btn.disabled = true);
    answeredCount++;

    if (selectedIndex === answerIndex) {
        buttons[selectedIndex].classList.add('correct');
        buttons[selectedIndex].querySelector('i').className = 'fa-solid fa-circle-check';
        score++;

        // 同じ問題でポイントが入るのは1回だけ
        const user = getSavedUser();
        const answered = new Set((user && user.answeredQuizzes) || []);
        const quizKey = String(q.id);
        if (answered.has(quizKey) || newlyAnswered.includes(quizKey)) {
            repeatCount++;
        } else {
            earnedPts += QUIZ_POINTS; // 1問正解で10pt
            newlyAnswered.push(quizKey);
        }
    } else {
        buttons[selectedIndex].classList.add('wrong');
        buttons[selectedIndex].querySelector('i').className = 'fa-solid fa-circle-xmark';

        // 正解のボタンを緑強調
        buttons[answerIndex].classList.add('correct');
    }

    // 解説表示
    const expBox = document.getElementById('quizExplanationBox');
    document.getElementById('quizExplanationText').textContent = q.explanation || "解説はありません。";
    expBox.classList.add('active');

    document.getElementById('btnNextQuiz').style.display = 'block';
};

window.nextQuestion = function () {
    currentQuizIndex++;
    showQuestion(currentQuizIndex);
};

async function showResult() {
    document.getElementById('quizMainArea').style.display = 'none';
    document.getElementById('quizResultArea').style.display = 'block';
    document.getElementById('quizProgressFill').style.width = '100%';

    document.getElementById('resultScore').textContent = score;
    document.getElementById('resultTotal').textContent = quizzes.length;

    let ptsText = `+${earnedPts} pt 獲得！`;
    if (repeatCount > 0) {
        ptsText += `（獲得済みの ${repeatCount} 問はポイント対象外）`;
    }
    document.getElementById('resultPtsText').textContent = ptsText;

    // ポイント加算処理
    busy = true;
    try {
        await commitProgress();
    } finally {
        busy = false;
    }
}

/* ---------- プルダウンで学科を切り替え ---------- */
async function onDeptChange(e) {
    const sel = e.target;
    const next = sel.value;
    if (next === currentDept) return;

    sel.disabled = true;
    try {
        // 切り替える前に、ここまでの正解分のポイントを加算しておく
        await commitProgress();
    } catch (err) {
        console.error("ポイント保存エラー:", err);
    }
    sel.disabled = false;

    startDept(next);
}

async function init() {
    const sel = document.getElementById('quizDeptSelect');
    if (sel) sel.addEventListener('change', onDeptChange);

    allQuizzes = await loadQuizzes();
    currentDept = pickInitialDept();
    buildDeptSelect();
    startDept(currentDept);
}

init();
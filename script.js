import { auth, db } from "./firebase-config.js";
import { collection, doc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { signOut } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { saveUserProgress, escapeHtml as esc } from "./user-sync.js";
import { isEventEnded, getEventEnd } from "./event-time.js";

// ==========================================
// 管理者設定エリア
// ==========================================

// 管理画面でまだ更新されていないときに表示する最終更新日時
const schoolEventsLastUpdated = "2026/10/13 14:10";

let currentUser = null;
let schoolEventsData = [];
let eventsLastUpdatedText = localStorage.getItem('kcr_events_last_updated') || schoolEventsLastUpdated;

// 学年自動進級の計算関数
function getCurrentAcademicYear() {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    return month >= 4 ? year : year - 1;
}

function checkAndAutoPromoteGrade(user) {
    if (!user || !user.grade) return user;
    if (user.grade === "既卒・その他") user.grade = "既卒生";

    const currentYear = getCurrentAcademicYear();
    if (!user.lastAcademicYear) {
        user.lastAcademicYear = currentYear;
        return user;
    }

    const diffYears = currentYear - user.lastAcademicYear;
    if (diffYears <= 0) return user;

    const gradeOrder = ["高校1年生", "高校2年生", "高校3年生", "既卒生"];
    const currentIndex = gradeOrder.indexOf(user.grade);

    if (currentIndex !== -1 && currentIndex < gradeOrder.length - 1) {
        let newIndex = currentIndex + diffYears;
        if (newIndex >= gradeOrder.length - 1) newIndex = gradeOrder.length - 1;
        user.grade = gradeOrder[newIndex];
    }

    user.lastAcademicYear = currentYear;
    return user;
}

window.addEventListener('DOMContentLoaded', () => {
    try {
        const savedUserJson = localStorage.getItem('kcr_user');

        if (!savedUserJson) {
            window.location.href = 'login.html';
            return;
        }

        currentUser = JSON.parse(savedUserJson);

        if (!currentUser) {
            localStorage.removeItem('kcr_user');
            window.location.href = 'login.html';
            return;
        }

        // 古い登録データ（department）にも対応
        if (!currentUser.dept && currentUser.department) currentUser.dept = currentUser.department;
        if (!currentUser.history) currentUser.history = [];

        currentUser = checkAndAutoPromoteGrade(currentUser);
        localStorage.setItem('kcr_user', JSON.stringify(currentUser));

        renderUserProfile();
        startSchoolEventsSync();
    } catch (err) {
        console.error("初期化エラー:", err);
        localStorage.removeItem('kcr_user');
        window.location.href = 'login.html';
    }
});

function getFormattedDate() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    return `${yyyy}/${mm}/${dd} ${hh}:${min}`;
}

async function addPointHistory(title, pts) {
    if (!currentUser) return;
    if (!currentUser.history) currentUser.history = [];

    currentUser.history.unshift({
        title: title,
        pts: pts,
        date: getFormattedDate()
    });

    currentUser.points = (currentUser.points || 0) + pts;

    // ローカルストレージ更新
    localStorage.setItem('kcr_user', JSON.stringify(currentUser));
    updatePointsDisplay(currentUser.points);

    // Firestore へのポイント・履歴の同期更新
    await saveUserProgress(currentUser);
}

function renderUserProfile() {
    if (!currentUser) return;

    const elName = document.getElementById('userName');
    const elSchool = document.getElementById('userSchool');
    const elGrade = document.getElementById('userGrade');
    const elDept = document.getElementById('userDept');

    if (elName) elName.textContent = currentUser.name || "ゲスト生徒";
    if (elSchool) elSchool.textContent = currentUser.school || "高校名未設定";
    if (elGrade) elGrade.textContent = currentUser.grade || "";
    if (elDept) elDept.textContent = currentUser.dept || "志望学科未設定";

    updatePointsDisplay(currentUser.points !== undefined ? currentUser.points : 0);
}

function updatePointsDisplay(pts) {
    const elPoints = document.getElementById('currentPoints');
    if (elPoints) elPoints.textContent = pts;
}

/* ==========================================
   学校行事イベント：Firestore をリアルタイム購読
   ========================================== */
function startSchoolEventsSync() {
    // まず前回の保存データ（オフライン用キャッシュ）で即表示
    try {
        const cached = localStorage.getItem('kcr_school_events');
        if (cached) schoolEventsData = JSON.parse(cached);
    } catch (e) {
        schoolEventsData = [];
    }
    renderSchoolEvents();

    // 管理者がイベントを追加・編集・削除すると、すぐ画面に反映される
    onSnapshot(collection(db, 'school_events'), snap => {
        schoolEventsData = snap.docs
            .map(d => d.data())
            .sort((a, b) => (b.order || 0) - (a.order || 0));
        localStorage.setItem('kcr_school_events', JSON.stringify(schoolEventsData));
        renderSchoolEvents();
    }, err => {
        console.error("イベント取得エラー:", err);
    });

    // 開いたままでも、終了時刻をすぎたイベントを1分ごとに自動で消す
    setInterval(renderSchoolEvents, 60 * 1000);

    // 最終更新日時
    onSnapshot(doc(db, 'meta', 'events'), snap => {
        const data = snap.data();
        if (data && data.lastUpdated) {
            eventsLastUpdatedText = data.lastUpdated;
            localStorage.setItem('kcr_events_last_updated', data.lastUpdated);
            renderSchoolEvents();
        }
    }, err => {
        console.error("最終更新日時の取得エラー:", err);
    });
}

function renderSchoolEvents() {
    const container = document.getElementById('schoolEventsList');
    const updatedElem = document.getElementById('schoolEventsLastUpdated');

    if (updatedElem) {
        updatedElem.textContent = `最終更新日時：${eventsLastUpdatedText}`;
    }

    if (!container) return;

    // イベント一覧の外側の枠（古い index.html でも枠がつくようにクラスを付ける）
    const panel = container.closest('section');
    if (panel) panel.classList.add('events-panel');

    // 終了日時（日付＋終了時刻）をすぎたイベントは表示しない
    const now = new Date();
    const visibleEvents = schoolEventsData.filter(ev => !isEventEnded(ev, now));

    if (visibleEvents.length === 0) {
        container.innerHTML = `<p style="color:var(--text-sub); text-align:center; padding:20px;">現在予定されているイベントはありません。</p>`;
        return;
    }

    // 開催が近い順に並べ、月ごとに見出しをつける
    visibleEvents.sort((a, b) => {
        const ea = getEventEnd(a), eb = getEventEnd(b);
        if (!ea && !eb) return 0;
        if (!ea) return 1;
        if (!eb) return -1;
        return ea - eb;
    });

    let lastMonth = null;
    const summaryHtml = `<div class="events-summary"><span><i class="fa-solid fa-flag-checkered"></i> 開催予定 <strong>${visibleEvents.length}</strong> 件</span><span class="events-summary-hint">${visibleEvents.length > 2 ? 'スクロールで続きを見られます' : ''}</span></div>`;

    container.innerHTML = summaryHtml + visibleEvents.map(ev => {
        const newBadgeHtml = ev.isNew ? `<span class="badge-new">NEW</span>` : '';

        const end = getEventEnd(ev);
        const monthLabel = end ? `${end.getFullYear()}年${end.getMonth() + 1}月` : '日程未定';
        let monthHtml = '';
        if (monthLabel !== lastMonth) {
            monthHtml = `<div class="events-month-label"><span>${monthLabel}</span></div>`;
            lastMonth = monthLabel;
        }

        return monthHtml + `
            <div class="school-event-card">
                <div class="event-card-top">
                    <span class="event-date-badge"><i class="fa-regular fa-calendar-days"></i> ${esc(ev.date)}</span>
                    ${newBadgeHtml}
                </div>
                <h4 class="school-event-title">${esc(ev.title)}</h4>
                <p class="school-event-desc">${esc(ev.description || '')}</p>
                <div class="school-event-meta">
                    <span><i class="fa-regular fa-clock"></i> ${esc(ev.time || '時間未定')}</span>
                    <span><i class="fa-solid fa-location-dot"></i> ${esc(ev.place || '場所未定')}</span>
                </div>
            </div>
        `;
    }).join('');
}

// グローバル関数としてHTMLイベント（onclick）から呼べるようwindowに紐付け
window.openScanner = function() {
    // QRコード読み取りは専用ページ（qr.html）でカメラを起動して行う
    window.location.href = 'qr.html';
};

window.closeScannerModal = function() {
    document.getElementById('scannerModal')?.classList.remove('active');
};

window.processScannedResult = function(title, addPts, stampIndex) {
    window.closeScannerModal();
    addPointHistory(title, addPts);

    alert(`【スキャン完了】\n「${title}」の読み取りに成功しました！\nキャンパスポイント +${addPts}pt 獲得！`);
};

window.openHistoryModal = function() {
    const modal = document.getElementById('historyModal');
    const container = document.getElementById('historyListContainer');
    if (!modal || !container) return;

    container.innerHTML = "";
    const history = currentUser?.history || [];

    if (history.length === 0) {
        container.innerHTML = `<div class="history-empty">履歴はまだありません</div>`;
    } else {
        container.innerHTML = history.map(item => {
            const isPlus = item.pts > 0;
            const ptsText = isPlus ? `+${item.pts} pt` : `${item.pts} pt`;
            const ptsClass = isPlus ? 'plus' : 'minus';

            return `
                <div class="history-item">
                    <div class="history-item-left">
                        <span class="history-item-title">${esc(item.title)}</span>
                        <span class="history-item-date">${esc(item.date)}</span>
                    </div>
                    <span class="history-item-pts ${ptsClass}">${ptsText}</span>
                </div>
            `;
        }).join('');
    }

    modal.classList.add('active');
};

window.closeHistoryModal = function() {
    document.getElementById('historyModal')?.classList.remove('active');
};

window.handleLogout = async function() {
    if (confirm("ログアウトしてログイン画面へ戻りますか？")) {
        try {
            await signOut(auth);
        } catch (err) {
            console.error("ログアウトエラー:", err);
        }
        localStorage.removeItem('kcr_user');
        window.location.href = 'login.html';
    }
};

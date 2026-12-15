// QRコード読み取りページ
// ・カメラを起動して、管理者が作った学科別QRを読み取る
// ・学科QRを読むと「来校受付」として 50pt（同じ学科のQRは1人1回まで）
// ・ユーザー側のポイント履歴と、管理者側の来校履歴(visits)に反映する
// ・読み取り用ライブラリ jsQR は qr.html で読み込み
import { saveUserProgress, saveVisit, getFormattedNow } from "./user-sync.js";
import { parseQrPayload } from "./qr-types.js";

const DEPT_QR_POINTS = 50;    // 来校受付（学科QR 1つ）あたりのポイント

let user = null;
let stream = null;
let scanning = false;
let lastMessageAt = 0;

const video = document.getElementById('qrVideo');
const statusEl = document.getElementById('qrStatus');
const cameraOff = document.getElementById('qrCameraOff');
const cameraCard = document.getElementById('qrCameraCard');
const resultCard = document.getElementById('qrResultCard');
const homeBtn = document.querySelector('.qr-home-btn');
const work = document.createElement('canvas');
const workCtx = work.getContext('2d', { willReadFrequently: true });

function getSavedUser() {
    try {
        const json = localStorage.getItem('kcr_user');
        return json ? JSON.parse(json) : null;
    } catch (e) {
        return null;
    }
}

function setStatus(text, isError) {
    statusEl.textContent = text;
    statusEl.classList.toggle('error', !!isError);
}

/* ---------- カメラ ---------- */
async function startCamera() {
    resultCard.style.display = 'none';
    cameraCard.style.display = 'block';
    homeBtn.style.display = 'block';
    setStatus('学院内に設置されているQRコードを枠に入れてください');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showCameraProblem('このブラウザ（または http のページ）ではカメラを使えません。下のボタンから写真で読み取れます。');
        return;
    }

    try {
        stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'environment' } },
            audio: false
        });
        video.srcObject = stream;
        await video.play();
        cameraOff.style.display = 'none';
        scanning = true;
        requestAnimationFrame(tick);
    } catch (err) {
        console.error('カメラ起動エラー:', err);
        showCameraProblem('カメラを使えませんでした。ブラウザのカメラ許可を確認してください。下のボタンから写真で読み取ることもできます。');
    }
}

function showCameraProblem(message) {
    cameraOff.style.display = 'flex';
    cameraOff.querySelector('span').textContent = 'カメラを使えません';
    setStatus(message, true);
}

function stopCamera() {
    scanning = false;
    if (stream) {
        stream.getTracks().forEach(t => t.stop());
        stream = null;
    }
    video.srcObject = null;
}

/* ---------- 読み取りループ ---------- */
function tick() {
    if (!scanning) return;

    if (video.readyState >= 2 && video.videoWidth > 0) {
        // 軽くするため、幅 480px に縮小して解析
        const w = Math.min(480, video.videoWidth);
        const h = Math.round(video.videoHeight * (w / video.videoWidth));
        work.width = w;
        work.height = h;
        workCtx.drawImage(video, 0, 0, w, h);

        const code = decode(workCtx.getImageData(0, 0, w, h));
        if (code && code.data) {
            handleCode(code.data);
        }
    }
    requestAnimationFrame(tick);
}

function decode(imageData) {
    if (typeof window.jsQR !== 'function') return null;
    return window.jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'dontInvert' });
}

/* ---------- 読み取った内容を処理 ---------- */
async function handleCode(text) {
    const type = parseQrPayload(text);

    // KCRのQRではない：読み続ける（メッセージは2秒に1回まで）
    if (!type) {
        const now = Date.now();
        if (now - lastMessageAt > 2000) {
            lastMessageAt = now;
            setStatus('KCRのQRコードではありません。別のQRコードを読み取ってください。', true);
        }
        return;
    }

    scanning = false;   // 二重に読み取らない

    if (type.kind === 'exchange') {
        stopCamera();
        showResult('info', 'ポイント交換用のQRコードです',
            '景品との交換は「ポイント交換」ページから行えます。', null);
        return;
    }

    await awardDeptPoints(type);
}

async function awardDeptPoints(type) {
    user = getSavedUser();
    if (!user) {
        window.location.href = 'login.html';
        return;
    }

    const scanned = new Set(user.scannedQr || []);
    stopCamera();

    // 同じ学科のQRは1回だけポイント対象
    if (scanned.has(type.id)) {
        showResult('info', `${type.name}は読み取り済みです`,
            'この学科のQRコードでは、すでに来校受付が済んでいます。ほかの学科のQRコードも探してみましょう！', null);
        return;
    }

    scanned.add(type.id);
    user.scannedQr = Array.from(scanned);
    user.points = (user.points || 0) + DEPT_QR_POINTS;
    if (!user.history) user.history = [];
    user.history.unshift({
        title: `来校受付（${type.name}）`,
        pts: DEPT_QR_POINTS,
        date: getFormattedNow()
    });
    localStorage.setItem('kcr_user', JSON.stringify(user));

    showResult('success', `来校受付しました！（${type.name}）`,
        `+${DEPT_QR_POINTS}pt 獲得！　現在 ${user.points}pt`, null);

    // Firestore（users/{email}）と、管理者側の来校履歴に反映
    await Promise.all([saveUserProgress(user), saveVisit(user, type)]);
}

function showResult(kind, title, text) {
    cameraCard.style.display = 'none';
    homeBtn.style.display = 'none';
    resultCard.style.display = 'block';
    resultCard.dataset.kind = kind;

    const icon = document.getElementById('qrResultIcon');
    icon.innerHTML = kind === 'success'
        ? '<i class="fa-solid fa-circle-check"></i>'
        : '<i class="fa-solid fa-circle-info"></i>';

    document.getElementById('qrResultTitle').textContent = title;
    document.getElementById('qrResultText').textContent = text;
}

/* ---------- 写真から読み取る（カメラが使えないとき用） ---------- */
document.getElementById('qrFileInput').addEventListener('change', e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;

    const img = new Image();
    img.onload = () => {
        const scale = Math.min(1, 1000 / Math.max(img.width, img.height));
        work.width = Math.round(img.width * scale);
        work.height = Math.round(img.height * scale);
        workCtx.drawImage(img, 0, 0, work.width, work.height);
        URL.revokeObjectURL(img.src);

        const code = decode(workCtx.getImageData(0, 0, work.width, work.height));
        if (code && code.data) {
            handleCode(code.data);
        } else {
            setStatus('写真からQRコードを見つけられませんでした。QRコード全体が写るように撮り直してください。', true);
        }
    };
    img.onerror = () => setStatus('画像を開けませんでした。', true);
    img.src = URL.createObjectURL(file);
});

document.getElementById('qrAgainBtn').addEventListener('click', startCamera);
window.addEventListener('pagehide', stopCamera);

/* ---------- 開始 ---------- */
if (!getSavedUser()) {
    window.location.href = 'login.html';
} else {
    startCamera();
}

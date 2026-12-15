import { db } from "./firebase-config.js";
import { collection, onSnapshot } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { saveUserProgress, saveExchange, escapeHtml as esc, getFormattedNow } from "./user-sync.js";
import { createScanner, decodeImageFile } from "./qr-scanner.js";
import { parseQrPayload } from "./qr-types.js";

let currentUser = null;
let shopItems = [];

function loadUserData() {
    const userJson = localStorage.getItem('kcr_user');
    if (userJson) {
        currentUser = JSON.parse(userJson);
        document.getElementById('userCurrentPoints').textContent = currentUser.points || 0;
    }
}

function renderShopItems() {
    const grid = document.getElementById('shopItemsGrid');
    if (!grid) return;

    const userPts = currentUser ? (currentUser.points || 0) : 0;

    if (shopItems.length === 0) {
        grid.innerHTML = `<p style="text-align:center; color:var(--text-sub); padding:30px; grid-column:span 2;">現在交換可能な景品はありません。</p>`;
        return;
    }

    grid.innerHTML = shopItems.map(item => {
        const cost = Number(item.cost);
        const canExchange = userPts >= cost;
        const btnClass = canExchange ? 'btn-exchange' : 'btn-exchange disabled';
        const btnText = canExchange ? `<i class="fa-solid fa-gift"></i> 交換する` : `ポイント不足`;

        return `
            <div class="shop-card">
                <div class="shop-card-img">
                    <img src="${esc(item.img || 'https://placehold.co/300x200/0d9488/ffffff?text=KCR')}" alt="${esc(item.name)}">
                </div>
                <div class="shop-card-body">
                    <h4 class="shop-card-title">${esc(item.name)}</h4>
                    <div class="shop-card-cost">
                        <i class="fa-solid fa-coins"></i> ${esc(cost)} pt
                    </div>
                    <button class="${btnClass}" ${!canExchange ? 'disabled' : ''} data-item-id="${esc(item.id)}">
                        ${btnText}
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

/* ==========================================
   景品交換：商品を押す → カメラが起動 → 「ポイント交換用」QRを読み取る → 交換
   ========================================== */
let exchangeTarget = null;    // 交換しようとしている景品
let exchanging = false;       // 交換処理中（二重に交換しない）
let lastMessageAt = 0;

const exVideo = document.getElementById('exchangeVideo');
const exModal = document.getElementById('exchangeModal');
const exStatus = document.getElementById('exchangeStatus');
const exCameraOff = document.getElementById('exchangeCameraOff');

function setExStatus(text, isError) {
    exStatus.textContent = text;
    exStatus.classList.toggle('error', !!isError);
}

const scanner = createScanner({
    video: exVideo,
    onCode: handleScanned,
    onProblem: msg => {
        exCameraOff.style.display = 'flex';
        exCameraOff.querySelector('span').textContent = 'カメラを使えません';
        setExStatus(msg, true);
    }
});

async function openExchange(item) {
    // 他の画面で増減している可能性があるので、最新のポイントを読み直す
    loadUserData();
    if (!currentUser) return;

    const cost = Number(item.cost);
    if ((currentUser.points || 0) < cost) {
        alert("ポイントが不足しています。");
        renderShopItems();
        return;
    }

    exchangeTarget = item;
    exchanging = false;

    document.getElementById('exchangeItemText').innerHTML =
        `<strong>${esc(item.name)}</strong>（${esc(cost)} pt）`;
    document.getElementById('exchangeScanArea').style.display = 'block';
    document.getElementById('exchangeDone').style.display = 'none';
    setExStatus('受付スタッフが提示する「ポイント交換用」のQRコードを読み取ってください');
    exCameraOff.style.display = 'flex';
    exCameraOff.querySelector('span').textContent = 'カメラを起動しています…';
    exModal.classList.add('active');

    const ok = await scanner.start();
    if (ok) exCameraOff.style.display = 'none';
}

function closeExchange() {
    scanner.stop();
    exModal.classList.remove('active');
    exchangeTarget = null;
}

// QRコードを読み取ったとき
function handleScanned(text) {
    if (exchanging || !exchangeTarget) return;

    const type = parseQrPayload(text);

    // 「ポイント交換用」以外のQRでは交換できない（読み続ける）
    if (!type || type.kind !== 'exchange') {
        const now = Date.now();
        if (now - lastMessageAt > 2000) {
            lastMessageAt = now;
            setExStatus('これは「ポイント交換用」のQRコードではありません。受付スタッフのQRコードを読み取ってください。', true);
        }
        return;
    }

    completeExchange(exchangeTarget);
}

async function completeExchange(item) {
    exchanging = true;
    scanner.stop();

    // 読み取っている間に変わっていないか、最新のポイントで確認
    loadUserData();
    const cost = Number(item.cost);
    if (!currentUser || (currentUser.points || 0) < cost) {
        setExStatus('ポイントが不足しているため交換できません。', true);
        exchanging = false;
        return;
    }

    currentUser.points -= cost;
    if (!currentUser.history) currentUser.history = [];
    currentUser.history.unshift({
        title: `景品交換：${item.name}`,
        pts: -cost,
        date: getFormattedNow()
    });

    localStorage.setItem('kcr_user', JSON.stringify(currentUser));
    document.getElementById('userCurrentPoints').textContent = currentUser.points;
    renderShopItems();

    document.getElementById('exchangeScanArea').style.display = 'none';
    document.getElementById('exchangeDoneTitle').textContent = `「${item.name}」と交換しました！`;
    document.getElementById('exchangeDoneText').textContent =
        `-${cost}pt　残り ${currentUser.points}pt\n受付スタッフにこの画面を見せてください。`;
    document.getElementById('exchangeDone').style.display = 'block';

    // Firestore（users/{email}）と、管理者側のポイント交換履歴に反映
    await Promise.all([saveUserProgress(currentUser), saveExchange(currentUser, item, cost)]);
}

document.getElementById('exchangeCloseBtn').addEventListener('click', closeExchange);
document.getElementById('exchangeDoneBtn').addEventListener('click', closeExchange);
window.addEventListener('pagehide', () => scanner.stop());

// 写真から読み取る（カメラが使えないとき用）
document.getElementById('exchangeFileInput').addEventListener('change', async e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;

    const text = await decodeImageFile(file);
    if (text) {
        handleScanned(text);
    } else {
        setExStatus('写真からQRコードを見つけられませんでした。QRコード全体が写るように撮り直してください。', true);
    }
});

// 交換ボタン（景品カードは再描画されるので、親要素でクリックを受ける）
document.getElementById('shopItemsGrid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-item-id]');
    if (!btn || btn.disabled) return;
    const item = shopItems.find(i => String(i.id) === btn.dataset.itemId);
    if (item) openExchange(item);
});

loadUserData();

// 前回のデータで先に表示
try {
    const cached = localStorage.getItem('kcr_shop_items');
    if (cached) shopItems = JSON.parse(cached);
} catch (e) {
    shopItems = [];
}
renderShopItems();

// 管理者が景品を変更すると、すぐに反映される
onSnapshot(collection(db, 'shop_items'), snap => {
    shopItems = snap.docs
        .map(d => d.data())
        .sort((a, b) => (a.order || 0) - (b.order || 0));
    localStorage.setItem('kcr_shop_items', JSON.stringify(shopItems));
    renderShopItems();
}, err => {
    console.error("景品取得エラー:", err);
});
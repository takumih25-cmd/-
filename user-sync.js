// ユーザーのポイント・履歴・クイズ／QR獲得済み情報を Firestore (users/{email}) に保存する共通処理
import { auth, db } from "./firebase-config.js";
import { doc, setDoc, collection, addDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

export async function saveUserProgress(user) {
    if (!user || !user.email) return false;
    try {
        // ページ読み込み直後はログイン状態の復元待ちが必要
        if (auth.authStateReady) await auth.authStateReady();
        if (!auth.currentUser) return false;

        const email = String(user.email).toLowerCase();
        await setDoc(doc(db, "users", email), {
            points: user.points || 0,
            history: user.history || [],
            answeredQuizzes: user.answeredQuizzes || [],
            scannedQr: user.scannedQr || [],
            gameMissions: user.gameMissions || []
        }, { merge: true });
        return true;
    } catch (err) {
        console.error("Firestore同期エラー:", err);
        return false;
    }
}

// 来校受付（学科QRの読み取り）を、管理者側の「来校履歴」(visits) に記録する
export async function saveVisit(user, type) {
    if (!user || !type) return false;
    try {
        await addDoc(collection(db, "visits"), {
            name: user.name || "",
            school: user.school || "",
            grade: user.grade || "",
            dept: user.dept || user.department || "",
            qrId: type.id,
            qrName: type.name,
            at: Date.now(),
            date: getFormattedNow()
        });
        return true;
    } catch (err) {
        console.error("来校履歴の保存エラー:", err);
        return false;
    }
}

// 景品交換を、管理者側の「ポイント交換履歴」(exchanges) に記録する
export async function saveExchange(user, item, cost) {
    if (!user || !item) return false;
    try {
        await addDoc(collection(db, "exchanges"), {
            name: user.name || "",
            school: user.school || "",
            grade: user.grade || "",
            dept: user.dept || user.department || "",
            itemId: String(item.id ?? ""),
            itemName: item.name || "",
            cost: Number(cost) || 0,
            at: Date.now(),
            date: getFormattedNow()
        });
        return true;
    } catch (err) {
        console.error("ポイント交換履歴の保存エラー:", err);
        return false;
    }
}

export function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
}

export function getFormattedNow() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    const hh = String(now.getHours()).padStart(2, "0");
    const min = String(now.getMinutes()).padStart(2, "0");
    return `${yyyy}/${mm}/${dd} ${hh}:${min}`;
}
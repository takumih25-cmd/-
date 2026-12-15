import { auth, db } from "./firebase-config.js";
import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import {
    doc,
    setDoc,
    getDoc
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const registerForm = document.getElementById("registerForm");
const loginForm = document.getElementById("loginForm");

/* ==========================================
   1. 新規会員登録（Firestore & localStorage）
   ========================================== */
if (registerForm) {
    registerForm.addEventListener("submit", async (e) => {
        e.preventDefault();

        // メールアドレスは小文字に統一（Firestoreのルールと一致させるため）
        const email = document.getElementById("regEmail").value.trim().toLowerCase();
        const password = document.getElementById("regPassword").value.trim();
        const name = document.getElementById("regName").value.trim();
        const school = document.getElementById("regSchool").value.trim();
        const grade = document.getElementById("regGrade").value;
        const dept = document.getElementById("regDepartment").value; // script.jsに合わせてdeptに統一

        const initialHistory = [];   // 新規登録のポイントはなし

        try {
            // ① Firebase Auth でアカウント作成
            const userCredential = await createUserWithEmailAndPassword(auth, email, password);
            const user = userCredential.user;

            const userData = {
                uid: user.uid,
                email: email,
                name: name,
                school: school,
                grade: grade,
                dept: dept,
                points: 0,   // 初期ポイントなし
                history: initialHistory,
                answeredQuizzes: [],
                scannedQr: [],
                createdAt: new Date().toISOString()
            };

            // ② Firestore に保存
            await setDoc(doc(db, "users", email), userData);

            // ③ script.js が読む 'kcr_user' にデータを保存
            localStorage.setItem("kcr_user", JSON.stringify(userData));

            alert("会員登録が完了しました！マイページへ移動します。");
            window.location.href = "./index.html";

        } catch (error) {
            console.error("登録エラー:", error);
            if (error.code === "auth/email-already-in-use") {
                alert("このメールアドレスは既に登録されています。ログインしてください。");
            } else if (error.code === "auth/weak-password") {
                alert("パスワードは6文字以上で設定してください。");
            } else {
                alert("登録に失敗しました: " + error.message);
            }
        }
    });
}

/* ==========================================
   2. ログイン（Firestoreから最新データ取得）
   ========================================== */
if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
        e.preventDefault();

        const email = document.getElementById("loginEmail").value.trim().toLowerCase();
        const password = document.getElementById("loginPassword").value.trim();

        try {
            // ① 認証
            await signInWithEmailAndPassword(auth, email, password);

            // ② Firestore から該当生徒のデータ読み込み
            const docRef = doc(db, "users", email);
            const docSnap = await getDoc(docRef);

            if (docSnap.exists()) {
                const userData = docSnap.data();

                // 古い登録データ（department）にも対応
                if (!userData.dept && userData.department) userData.dept = userData.department;
                if (!userData.history) userData.history = [];
                if (!userData.answeredQuizzes) userData.answeredQuizzes = [];
                if (!userData.scannedQr) userData.scannedQr = [];
                if (!userData.email) userData.email = email;

                // script.js が参照する 'kcr_user' キーで保存
                localStorage.setItem("kcr_user", JSON.stringify(userData));

                alert(`おかえりなさい、${userData.name}さん！`);
                window.location.href = "./index.html";
            } else {
                alert("生徒データが見つかりませんでした。");
            }

        } catch (error) {
            console.error("ログインエラー:", error);
            alert("メールアドレスまたはパスワードが正しくありません。");
        }
    });
}

function getFormattedDate() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    return `${yyyy}/${mm}/${dd} ${hh}:${min}`;
}
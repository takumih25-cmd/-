// イベントの「終了日時」を、入力された日付・時間の文章から読み取る共通処理
// ・日付   例: 2026年10月25日(日) / 2026/10/25 / 2026-10-25
// ・時間   例: 10:00 - 15:00 / 10:00〜15:00 / 15時30分 / 10:00
//   → 時間が複数あるときは「いちばん後ろ」を終了時刻として使う
//   → 時間が書かれていないときは、その日の 23:59 を終了時刻とする
//   → 日付が読み取れないとき（例: あああ）は、終了しない（ずっと表示）として扱う

function toHalf(value) {
    return String(value == null ? "" : value).normalize("NFKC");
}

export function getEventEnd(ev) {
    if (!ev) return null;

    const dateMatch = toHalf(ev.date).match(/(\d{4})\s*[年\/\-.]\s*(\d{1,2})\s*[月\/\-.]\s*(\d{1,2})/);
    if (!dateMatch) return null;

    const year = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const day = Number(dateMatch[3]);

    // 時間（「10:00」「15時30分」「15時」に対応）
    const timeMatches = [...toHalf(ev.time).matchAll(/(\d{1,2})\s*(?::|時)\s*(\d{2})?/g)];

    let hour = 23;
    let minute = 59;
    let second = 59;

    if (timeMatches.length > 0) {
        const last = timeMatches[timeMatches.length - 1];
        hour = Number(last[1]);
        minute = last[2] ? Number(last[2]) : 0;
        second = 0;
    }

    const end = new Date(year, month - 1, day, hour, minute, second);
    return isNaN(end.getTime()) ? null : end;
}

// 終了時刻をすぎていれば true
export function isEventEnded(ev, now = new Date()) {
    const end = getEventEnd(ev);
    return end !== null && now.getTime() > end.getTime();
}

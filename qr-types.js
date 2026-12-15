// QRコードの種類（管理画面のQR生成と、ユーザー側の読み取りで共通して使う）
// ・QRに入る文字は「kcr:」＋ID（例: kcr:dept-PT）。毎回同じ内容になります。
// ・ユーザー側で読み取ったときは parseQrPayload() で、どの学科か（またはポイント交換用か）を判別できます。

export const QR_PREFIX = "kcr:";

export const QR_TYPES = [
    { id: "dept-PT",  label: "PT（理学療法）",     name: "理学療法学科",     kind: "dept" },
    { id: "dept-OT",  label: "OT（作業療法）",     name: "作業療法学科",     kind: "dept" },
    { id: "dept-NS",  label: "NS（看護）",         name: "看護学科",         kind: "dept" },
    { id: "dept-CW",  label: "CW（介護福祉）",     name: "介護福祉学科",     kind: "dept" },
    { id: "dept-IS",  label: "IS（情報システム）", name: "情報システム学科", kind: "dept" },
    { id: "exchange", label: "ポイント交換用",     name: "ポイント交換用",   kind: "exchange" }
];

// QRに入れる文字列を作る
export function qrPayload(id) {
    return QR_PREFIX + id;
}

// 読み取った文字列から、QRの種類を調べる（KCRのQRでなければ null）
export function parseQrPayload(text) {
    const t = String(text == null ? "" : text).trim();
    if (!t.startsWith(QR_PREFIX)) return null;
    const id = t.slice(QR_PREFIX.length);
    return QR_TYPES.find(type => type.id === id) || null;
}

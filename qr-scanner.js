// カメラでQRコードを読み取る共通部品（ポイント交換ページなどで使う）
// ・読み取りライブラリ jsQR を、使うページで先に読み込んでおくこと
//
// 使い方:
//   const scanner = createScanner({ video, onCode: text => {...}, onProblem: msg => {...} });
//   await scanner.start();   // カメラ起動（読み取れるたびに onCode が呼ばれる）
//   scanner.stop();          // カメラ停止

export function createScanner({ video, onCode, onProblem }) {
    let stream = null;
    let scanning = false;
    const work = document.createElement('canvas');
    const ctx = work.getContext('2d', { willReadFrequently: true });

    function decode(imageData) {
        if (typeof window.jsQR !== 'function') return null;
        return window.jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'dontInvert' });
    }

    function tick() {
        if (!scanning) return;

        if (video.readyState >= 2 && video.videoWidth > 0) {
            // 軽くするため、幅 480px に縮小して解析
            const w = Math.min(480, video.videoWidth);
            const h = Math.round(video.videoHeight * (w / video.videoWidth));
            work.width = w;
            work.height = h;
            ctx.drawImage(video, 0, 0, w, h);

            const code = decode(ctx.getImageData(0, 0, w, h));
            if (code && code.data && scanning) onCode(code.data);
        }
        if (scanning) requestAnimationFrame(tick);
    }

    async function start() {
        stop();

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            if (onProblem) onProblem('このブラウザ（または http のページ）ではカメラを使えません。下のボタンから写真で読み取れます。');
            return false;
        }

        try {
            stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: { ideal: 'environment' } },
                audio: false
            });
            video.srcObject = stream;
            await video.play();
            scanning = true;
            requestAnimationFrame(tick);
            return true;
        } catch (err) {
            console.error('カメラ起動エラー:', err);
            if (onProblem) onProblem('カメラを使えませんでした。ブラウザのカメラ許可を確認してください。下のボタンから写真で読み取ることもできます。');
            return false;
        }
    }

    function stop() {
        scanning = false;
        if (stream) {
            stream.getTracks().forEach(t => t.stop());
            stream = null;
        }
        video.srcObject = null;
    }

    return { start, stop };
}

// 写真（画像ファイル）からQRコードを読み取る。読めなければ null
export function decodeImageFile(file) {
    return new Promise(resolve => {
        if (typeof window.jsQR !== 'function') { resolve(null); return; }

        const img = new Image();
        img.onload = () => {
            const scale = Math.min(1, 1000 / Math.max(img.width, img.height));
            const c = document.createElement('canvas');
            c.width = Math.round(img.width * scale);
            c.height = Math.round(img.height * scale);
            const ctx = c.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(img, 0, 0, c.width, c.height);
            URL.revokeObjectURL(img.src);

            const data = ctx.getImageData(0, 0, c.width, c.height);
            const code = window.jsQR(data.data, data.width, data.height, { inversionAttempts: 'dontInvert' });
            resolve(code && code.data ? code.data : null);
        };
        img.onerror = () => resolve(null);
        img.src = URL.createObjectURL(file);
    });
}
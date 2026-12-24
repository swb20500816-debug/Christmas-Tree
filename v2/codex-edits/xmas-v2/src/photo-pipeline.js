/* 独立照片编解码管线：由 scripts/build.mjs 注入到主页面，避免继续膨胀 page.html。 */
// --- PHOTO PIPELINE（异步解码 + 离屏编码；树上 800px、聚焦 1920px） ---
function dataUrlToBlob(dataUrl) {
    if (!isImageDataUrl(dataUrl)) throw new Error('不支持的图片数据');
    const comma = dataUrl.indexOf(',');
    if (comma < 0) throw new Error('图片数据格式无效');
    const head = dataUrl.slice(5, comma), body = dataUrl.slice(comma + 1);
    const mime = head.split(';')[0] || 'image/jpeg';
    if (head.indexOf(';base64') < 0) return new Blob([decodeURIComponent(body)], { type: mime });
    const binary = atob(body);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
}
async function blobToDataUrl(blob) {
    if (typeof FileReader !== 'undefined') {
        return await new Promise(function (resolve, reject) {
            const reader = new FileReader();
            reader.onload = function () { resolve(String(reader.result || '')); };
            reader.onerror = function () { reject(reader.error || new Error('图片读取失败')); };
            reader.readAsDataURL(blob);
        });
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return 'data:' + (blob.type || 'image/jpeg') + ';base64,' + btoa(binary);
}
async function photoRecordToBlob(photo, hd) {
    const blob = hd ? photo && photo.hdBlob : photo && photo.blob;
    if (isImageBlob(blob)) return blob;
    const url = hd ? photo && photo.hd : photo && photo.src;
    if (isImageDataUrl(url)) return dataUrlToBlob(url);
    if (isBlobUrl(url)) {
        try { const res = await fetch(url); if (res.ok) return await res.blob(); } catch (e) {}
    }
    return null;
}
// IndexedDB 新格式只保存二进制 Blob 和宽高比，不再把 Base64 文本写进本机数据库。
async function serializePhotosForStorage(list) {
    const clean = sanitizeMemoryPhotos(list);
    const out = [];
    for (const photo of clean) {
        try {
            const blob = await photoRecordToBlob(photo, false);
            if (!blob) continue;
            const item = { blob: blob, aspect: photo.aspect };
            const hdBlob = await photoRecordToBlob(photo, true);
            if (hdBlob) item.hdBlob = hdBlob;
            out.push(item);
        } catch (e) { /* 单张损坏数据不应阻止其余照片保存 */ }
    }
    return out;
}
// 兼容旧版 data URL 数据：读取时转成 Blob 并生成受跟踪的 Object URL，下次保存自动迁移。
async function hydrateStoredPhotos(list) {
    const clean = sanitizeMemoryPhotos(list);
    const out = [];
    for (const photo of clean) {
        try {
            const blob = await photoRecordToBlob(photo, false);
            if (!blob) continue;
            let hdBlob = null;
            try { hdBlob = await photoRecordToBlob(photo, true); } catch (e) {}
            out.push(createRuntimePhotoRecord(blob, hdBlob, photo.aspect));
        } catch (e) { /* 跳过无法解码的旧记录 */ }
    }
    return out;
}
async function decodePhotoSource(file) {
    if (typeof createImageBitmap === 'function') {
        try {
            const bitmap = await createImageBitmap(file);
            return {
                source: bitmap, width: bitmap.width, height: bitmap.height,
                release: function () { try { if (bitmap.close) bitmap.close(); } catch (e) {} }
            };
        } catch (e) {}
    }
    const url = URL.createObjectURL(file);
    try {
        const img = await new Promise(function (resolve, reject) {
            const image = new Image();
            image.onload = function () { resolve(image); };
            image.onerror = function () { reject(new Error('无法读取图片')); };
            image.src = url;
        });
        return {
            source: img, width: img.naturalWidth || img.width, height: img.naturalHeight || img.height,
            release: function () { try { URL.revokeObjectURL(url); } catch (e) {} }
        };
    } catch (e) { try { URL.revokeObjectURL(url); } catch (ignored) {} throw e; }
}
async function encodeJpegBlob(source, width, height, quality) {
    if (typeof OffscreenCanvas === 'function') {
        try {
            const offscreen = new OffscreenCanvas(width, height);
            const ctx = offscreen.getContext('2d');
            ctx.fillStyle = '#f6ead6'; ctx.fillRect(0, 0, width, height);
            ctx.drawImage(source, 0, 0, width, height);
            const blob = await offscreen.convertToBlob({ type: 'image/jpeg', quality: quality });
            if (blob && blob.size) return blob;
        } catch (e) { /* 旧浏览器或特殊图片退回 DOM Canvas */ }
    }
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('当前设备无法处理图片');
    ctx.fillStyle = '#f6ead6'; ctx.fillRect(0, 0, width, height);
    ctx.drawImage(source, 0, 0, width, height);
    return await new Promise(function (resolve, reject) {
        canvas.toBlob(function (blob) {
            if (blob && blob.size) resolve(blob); else reject(new Error('图片编码失败'));
        }, 'image/jpeg', quality);
    });
}
async function preparePhoto(file) {
    const decoded = await decodePhotoSource(file);
    try {
        const sw = decoded.width, sh = decoded.height;
        if (!sw || !sh) throw new Error('图片尺寸无效');
        const scale = Math.min(1, XMAS_PHOTO_MAX_SIDE / Math.max(sw, sh));
        const w = Math.max(1, Math.round(sw * scale));
        const h = Math.max(1, Math.round(sh * scale));
        const lowBlob = await encodeJpegBlob(decoded.source, w, h, 0.82);
        let hdBlob = null;
        const hdScale = Math.min(1, XMAS_PHOTO_HD_MAX_SIDE / Math.max(sw, sh));
        const hw = Math.max(1, Math.round(sw * hdScale));
        const hh = Math.max(1, Math.round(sh * hdScale));
        if (hw > w || hh > h) hdBlob = await encodeJpegBlob(decoded.source, hw, hh, XMAS_PHOTO_HD_QUALITY);
        return createRuntimePhotoRecord(lowBlob, hdBlob, w / h);
    } finally { decoded.release(); }
}
window.XmasPreparePhoto = preparePhoto;

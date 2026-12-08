export async function compressPhoto(file) {
    if (!file?.type.startsWith('image/') || !file.size || file.size > 30 * 1024 * 1024) {
        throw Error('Selecione uma imagem de até 30 MB.');
    }
    const url = URL.createObjectURL(file);
    try {
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = document.createElement('canvas');
        let scale = Math.min(1, 1600 / Math.max(image.width, image.height));
        for (let attempt = 0; attempt < 5; attempt++, scale *= .75) {
            canvas.width = Math.max(1, Math.round(image.width * scale));
            canvas.height = Math.max(1, Math.round(image.height * scale));
            const context = canvas.getContext('2d');
            context.fillStyle = '#fff';
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.drawImage(image, 0, 0, canvas.width, canvas.height);
            for (const quality of [.82, .65, .45]) {
                const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
                if (blob?.size && blob.type === 'image/jpeg' && blob.size <= 2097152) return blob;
            }
        }
        throw Error('Não foi possível comprimir a imagem para até 2 MB.');
    } finally {
        URL.revokeObjectURL(url);
    }
}

// Compatibilidade com o bucket e os RPCs legados. O vínculo e o título
// do tópico determinam a apresentação, independentemente da pasta do objeto.
export const topicStorageType = 'before';

export async function readPhotos(query) {
    const rows = [];
    for (let start = 0; ; start += 100) {
        const {data, error} = await query().range(start, start + 99);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 100) return rows;
    }
}

export function photoPicker({photos, onFile, onExisting}) {
    const container = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'Adicionar fotografia';
    container.append(summary);
    for (const [label, camera] of [['Câmera', true], ['Galeria', false]]) {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*';
        input.hidden = true;
        if (camera) input.setAttribute('capture', 'environment');
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.onclick = () => input.click();
        input.onchange = () => {
            const file = input.files[0];
            input.value = '';
            if (file) onFile(file);
        };
        container.append(input, button);
    }
    if (photos.length) {
        const select = document.createElement('select');
        select.setAttribute('aria-label', 'Fotografia existente da OS');
        select.add(new Option('Selecionar fotografia existente da OS', ''));
        for (const photo of photos) select.add(new Option(photo.caption || 'Foto ' + photo.id.slice(0, 8), photo.id));
        select.onchange = () => {
            if (select.value) onExisting(select.value);
        };
        container.append(select);
    }
    return container;
}

export async function uploadPhoto(bucket, path, blob) {
    const {error} = await bucket.upload(path, blob, {contentType: 'image/jpeg', upsert: false});
    if (!error) return;
    // Uma resposta perdida pode deixar o objeto registrado no bucket.
    const existing = await bucket.download(path);
    if (existing.error) throw error;
    const uploaded = new Uint8Array(await existing.data.arrayBuffer());
    const selected = new Uint8Array(await blob.arrayBuffer());
    if (uploaded.length !== selected.length || !uploaded.every((byte, index) => byte === selected[index])) {
        throw Error('O arquivo remoto diverge da seleção.');
    }
}

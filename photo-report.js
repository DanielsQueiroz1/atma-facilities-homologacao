const phaseNames = {before: 'Antes', during: 'Durante', after: 'Depois'};

export function reportPhotoLabel(content, photo, historical = false) {
    const topics = historical
        ? (content.preventive_revisions || [])
            .filter(revision => revision.photos_snapshot.some(link => link.photo_id === photo.id))
            .map(revision => revision.task_snapshot.title)
        : (content.preventive_tasks || [])
            .filter(task => (task.photo_ids || []).includes(photo.id))
            .map(task => task.title);
    for (const link of content.checklist_photo_links || []) {
        if (link.photo_id === photo.id && link.question) topics.push(link.revision == null ? link.question : `${link.question} | revisão ${link.revision} | ${link.is_current ? 'vigente' : 'histórica'}`);
    }
    const titles = [...new Set(topics.filter(Boolean))];
    if (titles.length) return {title: 'Fotografia do tópico', caption: titles.join(' | '), topic: true};
    return {title: phaseNames[photo.photo_type] || photo.photo_type, caption: photo.caption || 'Sem legenda', topic: false};
}

export function reportPhotoGroups(content) {
    const photos = content.photos || [];
    if (content.work_order?.maintenance_type !== 'corrective') return [[null, photos]];
    const general = photos.filter(photo => !reportPhotoLabel(content, photo).topic);
    const groups = Object.entries(phaseNames).map(([phase, label]) => [label, general.filter(photo => photo.photo_type === phase)]);
    const other = photos.filter(photo => reportPhotoLabel(content, photo).topic || !Object.hasOwn(phaseNames, photo.photo_type));
    if (other.length) groups.push(['Outros registros', other]);
    return groups;
}

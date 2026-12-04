// V14.2
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('./sw.js', {scope:'./'}).catch(error => console.warn('PWA:', error.message));
}
let promptEvent;
const button = document.getElementById('install-app');
window.addEventListener('beforeinstallprompt', event => {
  if (!button) return;
  event.preventDefault(); promptEvent = event; button.hidden = false;
});
if (button) button.addEventListener('click', async () => {
  if (!promptEvent) return;
  const event = promptEvent; promptEvent = null; button.hidden = true;
  try { await event.prompt(); await event.userChoice; } catch (error) { console.warn('Instalação:', error.message); }
});
window.addEventListener('appinstalled', () => { if (button) button.hidden = true; promptEvent = null; });

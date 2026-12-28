import { useEffect, useState } from 'react';
import './pwa-install.css';

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
let pendingInstall: InstallEvent | null = null;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  pendingInstall = event as InstallEvent;
  window.dispatchEvent(new Event('upfund-install-available'));
});

export function PwaInstallPrompt() {
  const [available, setAvailable] = useState(Boolean(pendingInstall));
  useEffect(() => {
    const ready = () => setAvailable(true);
    const installed = () => { pendingInstall = null; setAvailable(false); };
    window.addEventListener('upfund-install-available', ready);
    window.addEventListener('appinstalled', installed);
    return () => { window.removeEventListener('upfund-install-available', ready); window.removeEventListener('appinstalled', installed); };
  }, []);
  async function install() {
    const event = pendingInstall;
    if (!event) return;
    pendingInstall = null;
    setAvailable(false);
    try { await event.prompt(); await event.userChoice; } catch { /* Browser may decline the prompt. */ }
  }
  if (!available || window.matchMedia('(display-mode: standalone)').matches) return null;
  return <aside className="pwa-install" aria-label="Install Upfund">
    <div><strong>Install Upfund</strong></div>
    <div className="pwa-install-actions"><button type="button" className="primary-button" onClick={() => void install()}>Install app</button><button type="button" className="text-button" onClick={() => setAvailable(false)}>Dismiss</button></div>
  </aside>;
}

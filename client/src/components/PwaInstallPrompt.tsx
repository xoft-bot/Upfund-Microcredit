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
  const [visible, setVisible] = useState(false);
  const [instructions, setInstructions] = useState(false);
  const [native, setNative] = useState(Boolean(pendingInstall));
  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    let dismissed = false;
    try { dismissed = sessionStorage.getItem('upfund-install-dismissed') === '1' || localStorage.getItem('upfund-installed') === '1'; } catch { /* storage unavailable */ }
    if (!standalone && !dismissed) setVisible(true);
    const available = () => setNative(true);
    const installed = () => { pendingInstall = null; setVisible(false); setInstructions(false); try { localStorage.setItem('upfund-installed', '1'); } catch { /* storage unavailable */ } };
    window.addEventListener('upfund-install-available', available);
    window.addEventListener('appinstalled', installed);
    return () => { window.removeEventListener('upfund-install-available', available); window.removeEventListener('appinstalled', installed); };
  }, []);
  function dismiss() {
    setVisible(false); setInstructions(false);
    try { sessionStorage.setItem('upfund-install-dismissed', '1'); } catch { /* storage unavailable */ }
  }
  async function install() {
    if (!pendingInstall) { setInstructions(true); return; }
    const event = pendingInstall; pendingInstall = null; setNative(false);
    try { await event.prompt(); const choice = await event.userChoice; if (choice.outcome === 'accepted') setVisible(false); else dismiss(); }
    catch { setInstructions(true); }
  }
  if (!visible) return null;
  return <aside className="pwa-install" aria-label="Install Upfund">
    <div><strong>Install Upfund</strong><p>Keep Upfund on your device for quick access.</p>
      {instructions && <p role="status">On iPhone or iPad, tap Share, then Add to Home Screen. On Android or desktop, open your browser menu and choose Install app or Add to Home Screen.</p>}
    </div>
    <div className="pwa-install-actions"><button type="button" className="primary-button" onClick={() => void install()}>{native ? 'Install app' : 'How to install'}</button><button type="button" className="text-button" onClick={dismiss}>Not now</button></div>
  </aside>;
}

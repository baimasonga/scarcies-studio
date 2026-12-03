// Shows its children in a separate window (the fitting mirror popped out of
// the app). The window gets copies of the app's stylesheets and React renders
// into it through a portal, so the 3D view keeps working with the same state.
// If the window cannot be opened (blocked, or the host does not allow it),
// onClose(true) is called at once and the caller shows the panel in the app.

import { ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export function PopoutWindow({ title, name, width = 560, height = 760, onClose, children }: { title: string; name: string; width?: number; height?: number; onClose(blocked: boolean): void; children: ReactNode }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    let w: Window | null = null;
    try {
      const left = Math.max(0, window.screenX + window.outerWidth - width - 40);
      const top = Math.max(0, window.screenY + 80);
      w = window.open('', name, `popup=yes,width=${width},height=${height},left=${left},top=${top}`);
      // a window we cannot write into (another origin) is no use
      if (w && !w.document) w = null;
    } catch {
      w = null;
    }
    if (!w) {
      closeRef.current(true);
      return;
    }
    const doc = w.document;
    doc.title = title;
    doc.head.querySelectorAll('[data-scarcies-style]').forEach((n) => n.remove());
    document.querySelectorAll('link[rel=stylesheet], style').forEach((n) => {
      const copy = n.cloneNode(true) as HTMLElement;
      if (copy instanceof HTMLLinkElement) copy.href = (n as HTMLLinkElement).href; // absolute: about:blank has no base
      copy.setAttribute('data-scarcies-style', '');
      doc.head.appendChild(copy);
    });
    doc.body.innerHTML = '';
    doc.body.className = 'popout-body';
    const root = doc.createElement('div');
    root.className = 'popout-root';
    doc.body.appendChild(root);
    setHost(root);
    let done = false;
    const closed = () => {
      if (done) return;
      done = true;
      setHost(null);
      closeRef.current(false);
    };
    w.addEventListener('pagehide', closed);
    const timer = window.setInterval(() => w!.closed && closed(), 400);
    const mainGone = () => w && !w.closed && w.close();
    window.addEventListener('beforeunload', mainGone);
    return () => {
      done = true;
      window.clearInterval(timer);
      window.removeEventListener('beforeunload', mainGone);
      w!.removeEventListener('pagehide', closed);
      if (!w!.closed) w!.close();
    };
    // the window opens once; the title can change without reopening it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (host) host.ownerDocument.title = title;
  }, [host, title]);
  return host ? createPortal(children, host) : null;
}

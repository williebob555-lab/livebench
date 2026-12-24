import { IconButton, useObservable } from '@livebench/ui';
import { X } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { useApp } from './shell.tsx';

/** A page without dockable panels. One that floats above the bench stands beside it instead. */
export function PageWithPanel({ children }: { children: ReactNode }) {
  const app = useApp();
  const open = useObservable(app.beside);
  const panel = app.panels.find(({ id }) => id === open);
  return (
    <div className="page-with-panel">
      <div className="page">{children}</div>
      {panel && (
        <Beside title={panel.title} onClose={() => app.beside.set(null)}>
          <panel.component />
        </Beside>
      )}
    </div>
  );
}

interface BesideProps {
  title: string;
  onClose(): void;
  children: ReactNode;
}

function Beside({ title, onClose, children }: BesideProps) {
  const content = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current) return;
    wasOpen.current = true;
    content.current?.querySelector<HTMLElement>('[data-first-focus]')?.focus();
  }, []);
  return (
    <aside className="beside" aria-label={title}>
      <header>
        <h2>{title}</h2>
        <IconButton title={`Close ${title.toLowerCase()}`} side="left" onClick={onClose}>
          <X aria-hidden />
        </IconButton>
      </header>
      <div ref={content} className="beside-content">
        {children}
      </div>
    </aside>
  );
}

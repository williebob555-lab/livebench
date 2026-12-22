import { Button, IconButton, useObservable } from '@livebench/ui';
import { X } from 'lucide-react';
import { useApp } from './shell.tsx';

export function Notices() {
  const app = useApp();
  const notices = useObservable(app.notices);
  return (
    <div className="notices" aria-live="polite">
      {notices.map(({ id, tone, title, detail, action }) => (
        <div key={id} className="notice" data-tone={tone}>
          <div className="notice-text">
            <strong>{title}</strong>
            {detail && <p>{detail}</p>}
            {action && (
              <Button
                onClick={() => {
                  app.dismissNotice(id);
                  action.run();
                }}
              >
                {action.label}
              </Button>
            )}
          </div>
          <IconButton title="Dismiss" onClick={() => app.dismissNotice(id)}>
            <X />
          </IconButton>
        </div>
      ))}
    </div>
  );
}

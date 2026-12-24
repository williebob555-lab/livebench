import { BenchProvider } from '@livebench/module';
import { TooltipProvider, useObservable } from '@livebench/ui';
import { createContext, useContext } from 'react';
import type { App } from '../app.ts';
import { CommandSearch } from './command-search.tsx';
import { ControlsDialog } from './controls-dialog.tsx';
import { Notices } from './notices.tsx';
import { PageWithPanel } from './page-with-panel.tsx';
import { PanelLayout } from './panel-layout.tsx';
import { SettingsDialog } from './settings-dialog.tsx';
import { StartScreen } from './start-screen.tsx';
import { StatusBar } from './status-bar.tsx';
import { TitleBar } from './title-bar.tsx';
import { TransportBar } from './transport-bar.tsx';
import { UnsavedQuestion } from './unsaved-question.tsx';

const AppContext = createContext<App | null>(null);

export function useApp(): App {
  const app = useContext(AppContext);
  if (!app) throw new Error('useApp needs the Shell above it');
  return app;
}

export function Shell({ app }: { app: App }) {
  const circuit = useObservable(app.circuit);
  const overlay = useObservable(app.overlay);
  const screen = useObservable(app.screen);
  const closeOverlay = () => app.overlay.set('none');
  return (
    <AppContext value={app}>
      <BenchProvider value={app}>
        <TooltipProvider delayDuration={450} skipDelayDuration={200}>
          <div className="shell">
            <TitleBar />
            {screen ? (
              <PageWithPanel>
                <screen.component />
              </PageWithPanel>
            ) : circuit ? (
              <>
                <PanelLayout key={circuit.get().id} />
                <TransportBar />
                <StatusBar />
              </>
            ) : (
              <PageWithPanel>
                <StartScreen />
              </PageWithPanel>
            )}
          </div>
          {overlay === 'commands' && <CommandSearch onClose={closeOverlay} />}
          {overlay === 'controls' && <ControlsDialog onClose={closeOverlay} />}
          {overlay === 'settings' && <SettingsDialog onClose={closeOverlay} />}
          <UnsavedQuestion />
          <Notices />
        </TooltipProvider>
      </BenchProvider>
    </AppContext>
  );
}

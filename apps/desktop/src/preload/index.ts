import { contextBridge, type IpcRendererEvent, ipcRenderer } from 'electron';
import { CORE_PORT_MESSAGE, type DesktopApi } from '../shared/api.ts';

function listen<T extends unknown[]>(channel: string, listener: (...args: T) => void): () => void {
  const wrapped = (_event: IpcRendererEvent, ...args: unknown[]) => listener(...(args as T));
  ipcRenderer.on(channel, wrapped);
  return () => ipcRenderer.off(channel, wrapped);
}

const api: DesktopApi = {
  platform: process.platform as DesktopApi['platform'],
  appVersion: __APP_VERSION__,
  initialSettings: ipcRenderer.sendSync('app:initial-settings'),

  setSetting: (key, value) => ipcRenderer.send('app:set-setting', key, value),
  setTheme: (theme, bar) => ipcRenderer.send('app:set-theme', theme, bar),
  openExternal: (link) => ipcRenderer.send('app:open-external', link),

  files: {
    open: () => ipcRenderer.invoke('files:open'),
    choose: (request) => ipcRenderer.invoke('files:choose', request),
    readText: (request) => ipcRenderer.invoke('files:read-text', request),
    export: (request) => ipcRenderer.invoke('files:export', request),
    openPath: (path) => ipcRenderer.invoke('files:open-path', path),
    openOrCreate: (path, text, restart) =>
      ipcRenderer.invoke('files:open-or-create', path, text, restart),
    save: (request) => ipcRenderer.invoke('files:save', request),
    recent: () => ipcRenderer.invoke('files:recent'),
    forgetRecent: (path) => ipcRenderer.invoke('files:forget-recent', path),
    keepRecovery: (copy) => ipcRenderer.invoke('files:keep-recovery', copy),
    discardRecovery: (id) => ipcRenderer.invoke('files:discard-recovery', id),
    accept: (path) => ipcRenderer.invoke('files:accept', path),
    recoverable: () => ipcRenderer.invoke('files:recoverable'),
    claimRecovery: (work) => ipcRenderer.invoke('files:claim-recovery', work),
    dropRecovery: (key) => ipcRenderer.invoke('files:drop-recovery', key),
    onOpenRequest: (listener) => {
      const stop = listen('files:open-request', listener);
      ipcRenderer.send('files:ready');
      return stop;
    },
    onReplaced: (listener) => listen('files:replaced', listener),
  },

  folder: {
    state: () => ipcRenderer.invoke('folder:state'),
    choose: () => ipcRenderer.invoke('folder:choose'),
    useFound: () => ipcRenderer.invoke('folder:use-found'),
    setAside: (path) => ipcRenderer.invoke('folder:set-aside', path),
    retireChallenges: (run) => ipcRenderer.invoke('folder:retire-challenges', run),
    rename: (from, to) => ipcRenderer.invoke('folder:rename', from, to),
    reveal: () => ipcRenderer.send('folder:reveal'),
    onChange: (listener) => listen('folder:change', listener),
  },

  updates: {
    state: () => ipcRenderer.invoke('updates:state'),
    onState: (listener) => listen('updates:state', listener),
    check: () => ipcRenderer.send('updates:check'),
    download: () => ipcRenderer.send('updates:download'),
    install: () => ipcRenderer.send('updates:install'),
  },

  logs: {
    read: (kind) => ipcRenderer.invoke('logs:read', kind),
    write: (kind, text) => ipcRenderer.invoke('logs:write', kind, text),
    onChange: (listener) => listen('logs:change', listener),
  },

  music: {
    list: () => ipcRenderer.invoke('music:list'),
    reveal: () => ipcRenderer.send('music:reveal'),
  },

  core: {
    connect: () => ipcRenderer.send('core:connect'),
    onStopped: (listener) => listen('core:stopped', listener),
  },

  window: {
    onCloseRequest: (listener) => listen('window:close-request', listener),
    close: () => ipcRenderer.send('window:close'),
    toggleFullScreen: () => ipcRenderer.send('window:toggle-full-screen'),
    zoom: (change) => ipcRenderer.send('window:zoom', change),
    toggleDevTools: () => ipcRenderer.send('window:toggle-dev-tools'),
  },
};

contextBridge.exposeInMainWorld('desktop', api);

ipcRenderer.on('core:port', (event) => {
  window.postMessage(CORE_PORT_MESSAGE, '*', [...event.ports]);
});

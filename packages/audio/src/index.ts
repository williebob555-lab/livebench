import './audio.css';
import type { BenchContext, BenchModule } from '@livebench/module';
import { SILENT_DB } from '@livebench/protocol';
import { AudioLines, Bell, Mic, Music, SkipForward, Volume1, Volume2, VolumeX } from 'lucide-react';
import { BenchSection } from './bench/bench-section.tsx';
import { startBenchSounds } from './bench/bench-sounds.ts';
import { benchSoundsOn } from './bench/settings.ts';
import { MicrophoneFace } from './microphone-face.tsx';
import { musicOf, musicOn, startMusic } from './music/music.ts';
import { MusicSection } from './music/music-section.tsx';
import { PlayerFace } from './player-face.tsx';
import { SoundSettings } from './sound-settings.tsx';
import { SoundStatus } from './sound-status.tsx';
import { SpeakerFace } from './speaker-face.tsx';

const VOLUME_STEP = 3;

export const audioModule: BenchModule = {
  id: 'audio',
  faces: {
    'audio-input': MicrophoneFace,
    'audio-file': PlayerFace,
    'audio-output': SpeakerFace,
  },
  settings: [
    { id: 'audio', title: 'Sound', component: SoundSettings },
    { id: 'audio.bench', title: 'Bench sounds', component: BenchSection },
    { id: 'audio.music', title: 'Music', component: MusicSection },
  ],
  status: [{ id: 'audio', side: 'right', component: SoundStatus }],
  commands: [
    {
      id: 'audio.mute',
      title: 'Mute or unmute sound',
      description: 'Silences the app. The circuit keeps running.',
      icon: VolumeX,
      keywords: ['silence', 'quiet', 'volume', 'speaker'],
      shortcut: 'Mod+M',
      menu: { name: 'Simulation', group: 9 },
      run: ({ audio }) => audio.change({ muted: !audio.settings.get().muted }),
    },
    {
      id: 'audio.louder',
      title: 'Louder',
      description: `Raises the volume by ${VOLUME_STEP} dB.`,
      icon: Volume2,
      keywords: ['volume up'],
      shortcut: 'Mod+Up',
      run: ({ audio }) =>
        audio.change({ volumeDb: Math.min(0, audio.settings.get().volumeDb + VOLUME_STEP) }),
    },
    {
      id: 'audio.quieter',
      title: 'Quieter',
      description: `Lowers the volume by ${VOLUME_STEP} dB.`,
      icon: Volume1,
      keywords: ['volume down', 'softer'],
      shortcut: 'Mod+Down',
      run: ({ audio }) =>
        audio.change({
          volumeDb: Math.max(SILENT_DB, audio.settings.get().volumeDb - VOLUME_STEP),
        }),
    },
    {
      id: 'audio.benchSounds',
      title: 'Turn the sounds of the bench on or off',
      description: 'Sounds for placing, wiring and switching. The circuit stays audible.',
      icon: Bell,
      keywords: ['effects', 'clicks', 'interface', 'silence'],
      run: ({ settings }) => settings.set(benchSoundsOn, !settings.get(benchSoundsOn)),
    },
    {
      id: 'audio.music',
      title: 'Turn the music on or off',
      description: 'Music for the start screen and the workspace. The circuit stays audible.',
      icon: Music,
      keywords: ['soundtrack', 'song', 'silence'],
      menu: { name: 'View', group: 9 },
      run: ({ settings }) => settings.set(musicOn, !settings.get(musicOn)),
    },
    {
      id: 'audio.nextTrack',
      title: 'Next track',
      description: 'Goes on with other music for where you are.',
      icon: SkipForward,
      keywords: ['music', 'skip', 'song'],
      enabled: (bench) => musicOf(bench).player.playing.get() !== null,
      run: (bench) => musicOf(bench).player.next(),
    },
    {
      id: 'audio.microphone',
      title: 'Turn the microphone on or off',
      description: 'Lets circuits hear your microphone or line input.',
      icon: Mic,
      keywords: ['mic', 'record', 'input', 'voice'],
      run: ({ audio }) => audio.change({ inputAllowed: !audio.settings.get().inputAllowed }),
    },
    {
      id: 'audio.testSound',
      title: 'Play test sound',
      description: 'Two short notes, left then right, to check your speakers.',
      icon: AudioLines,
      keywords: ['check speakers', 'headphones'],
      run: ({ audio }) => audio.playTestSound(),
    },
  ],
  start: (bench) => {
    const stops = [startBenchSounds(bench), startMusic(bench), announceHolds(bench)];
    return () => {
      for (const stop of stops) stop();
    };
  },
};

let announced: string | null = null;

const announceHolds = ({ audio, notify }: BenchContext) =>
  // The speaker can be out of view when sound stops for safety, so say it in any case.
  audio.status.subscribe(() => {
    const hold = audio.status.get()?.hold ?? null;
    if (hold === announced) return;
    announced = hold;
    if (!hold) return;
    notify({
      tone: 'problem',
      title: hold === 'feedback' ? 'Stopped a howl' : 'Sound moved to other speakers',
      detail:
        hold === 'feedback'
          ? 'The microphone heard the speakers. Lower the volume or use headphones.'
          : 'The microphone is on and can hear them, so the sound is off for now.',
      action: { label: 'Turn sound back on', run: audio.resume },
    });
  });

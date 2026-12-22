import type { CommandContribution } from '@livebench/module';
import { Pause, Play, Rewind, StepBack, StepForward } from 'lucide-react';
import type { Transport } from '../transport.ts';

export function transportCommands(transport: Transport): CommandContribution[] {
  const enabled = transport.available;
  return [
    {
      id: 'transport.toggle',
      title: 'Run or pause',
      description: 'Lets time in the circuit run, or stops it where it is.',
      icon: Play,
      keywords: ['play', 'start', 'stop', 'simulate'],
      shortcut: 'Space',
      menu: { name: 'Simulation', group: 1 },
      enabled,
      run: () => transport.toggle(),
    },
    {
      id: 'transport.pause',
      title: 'Pause',
      description: 'Stops time. Everything keeps its present voltage and current.',
      icon: Pause,
      keywords: ['stop', 'freeze', 'hold'],
      menu: { name: 'Simulation', group: 1 },
      enabled,
      run: () => transport.pause(),
    },
    {
      id: 'transport.reverse',
      title: 'Run backwards',
      description: 'Plays back what happened, in reverse, to see how the circuit got here.',
      icon: Rewind,
      keywords: ['rewind', 'back', 'reverse'],
      shortcut: 'Shift+Space',
      menu: { name: 'Simulation', group: 1 },
      enabled,
      run: () => transport.play('backward'),
    },
    {
      id: 'transport.stepForward',
      title: 'Step forward',
      description: 'Moves time ahead by one step and pauses.',
      icon: StepForward,
      keywords: ['next', 'advance'],
      shortcut: '.',
      menu: { name: 'Simulation', group: 2 },
      enabled,
      run: () => transport.stepOnce('forward'),
    },
    {
      id: 'transport.stepBack',
      title: 'Step back',
      description: 'Moves time back by one step and pauses.',
      icon: StepBack,
      keywords: ['previous', 'rewind'],
      shortcut: ',',
      menu: { name: 'Simulation', group: 2 },
      enabled,
      run: () => transport.stepOnce('backward'),
    },
    {
      id: 'transport.slower',
      title: 'Slower',
      description: 'Slows time down ten times, to follow fast changes.',
      keywords: ['speed', 'slow motion'],
      shortcut: '[',
      menu: { name: 'Simulation', group: 3 },
      run: () => transport.setSpeed(transport.speed.get() / 10),
    },
    {
      id: 'transport.faster',
      title: 'Faster',
      description: 'Speeds time up ten times, at most to real time.',
      keywords: ['speed'],
      shortcut: ']',
      menu: { name: 'Simulation', group: 3 },
      run: () => transport.setSpeed(transport.speed.get() * 10),
    },
    {
      id: 'transport.realTime',
      title: 'Real time',
      description: 'One second in the circuit takes one second. Sound plays at its true pitch.',
      keywords: ['speed', 'normal', '1x'],
      menu: { name: 'Simulation', group: 3 },
      run: () => transport.setSpeed(1),
    },
  ];
}

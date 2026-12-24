import { audioModule } from '@livebench/audio';
import { campaign } from '@livebench/campaign';
import { dataSheets } from '@livebench/datasheets';
import { examplesModule } from '@livebench/examples';
import { instruments } from '@livebench/instruments';
import { lessonsModule } from '@livebench/lessons';
import type { BenchModule } from '@livebench/module';
import { notepadModule } from '@livebench/notepad';
import { workspaceModule } from '@livebench/workspace';

/** Every feature in the app, in the order their panels, settings and status items appear. */
export const modules: BenchModule[] = [
  workspaceModule,
  instruments,
  audioModule,
  campaign,
  lessonsModule,
  examplesModule,
  dataSheets,
  notepadModule,
];

import { audioModule } from '@livebench/audio';
import { campaign } from '@livebench/campaign';
import { dataSheets } from '@livebench/datasheets';
import { instruments } from '@livebench/instruments';
import type { BenchModule } from '@livebench/module';
import { workspaceModule } from '@livebench/workspace';

/** Every feature in the app, in the order their panels, settings and status items appear. */
export const modules: BenchModule[] = [
  workspaceModule,
  instruments,
  audioModule,
  campaign,
  dataSheets,
];

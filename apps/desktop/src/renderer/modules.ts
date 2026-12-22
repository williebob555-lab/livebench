import { campaign } from '@livebench/campaign';
import { instruments } from '@livebench/instruments';
import type { BenchModule } from '@livebench/module';

/** Every feature in the app, in the order their panels, settings and status items appear. */
export const modules: BenchModule[] = [instruments, campaign];

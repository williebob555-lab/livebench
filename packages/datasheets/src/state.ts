import { booleanSetting } from '@livebench/module';
import { Observable } from '@livebench/ui';

/** Id of the sheet in the panel, or null for the list of all sheets. */
export const openSheet = new Observable<string | null>(null);

/** Whether every line of a sheet is explained, or only the ones that are opened. */
export const explainAll = booleanSetting('datasheets.explainAll', true);

export const PANEL = 'datasheets.sheet';

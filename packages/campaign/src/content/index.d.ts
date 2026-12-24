import type { Skill } from '../model/types.ts';

export { paths } from './paths.ts';
export { partPrice, rules } from './rules.ts';
export { equipment } from './shop.ts';
export declare const skills: Skill[];
export declare const skillById: ReadonlyMap<string, Skill>;

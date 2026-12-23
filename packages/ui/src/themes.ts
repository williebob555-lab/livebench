/** What the workbench is made of. The colours and textures are in themes.css. */
export const materials = {
  frame: ['walnut', 'vinyl', 'enamel', 'metal'],
  mat: ['green', 'blue', 'black', 'red'],
  pages: ['cream', 'white', 'night'],
  highlight: ['orange', 'red', 'yellow', 'blue'],
} as const;

export type Materials = { [K in keyof typeof materials]: (typeof materials)[K][number] };
export type MaterialKind = keyof Materials;
export const materialKinds = Object.keys(materials) as MaterialKind[];

/** Materials that go well together. The app starts with the first, see the settings. */
export const themes: readonly { id: string; name: string; materials: Materials }[] = [
  {
    id: 'laboratory',
    name: 'Laboratory',
    materials: { frame: 'enamel', mat: 'blue', pages: 'white', highlight: 'orange' },
  },
  {
    id: 'workshop',
    name: 'Workshop',
    materials: { frame: 'walnut', mat: 'green', pages: 'cream', highlight: 'orange' },
  },
  {
    id: 'amplifier',
    name: 'Amplifier',
    materials: { frame: 'vinyl', mat: 'red', pages: 'cream', highlight: 'yellow' },
  },
  {
    id: 'midnight',
    name: 'Midnight',
    materials: { frame: 'metal', mat: 'black', pages: 'night', highlight: 'orange' },
  },
];

/** The theme these materials make up, unless they have been mixed. */
export const themeOf = (chosen: Materials) =>
  themes.find((theme) => materialKinds.every((kind) => theme.materials[kind] === chosen[kind]));

import { useSetting } from '@livebench/module';
import {
  type MaterialKind,
  type Materials,
  materialKinds,
  materials,
  Segmented,
  themeOf,
  themes,
  useObservable,
} from '@livebench/ui';
import { materialSettings, themeSetting } from '../settings.ts';
import { useApp } from './shell.tsx';

const KINDS: { [K in MaterialKind]: { title: string; names: Record<Materials[K], string> } } = {
  frame: {
    title: 'Frame',
    names: { walnut: 'Wood', vinyl: 'Vinyl', enamel: 'Enamel', metal: 'Aluminium' },
  },
  mat: { title: 'Mat', names: { green: 'Green', blue: 'Blue', black: 'Black', red: 'Red' } },
  pages: { title: 'Pages', names: { cream: 'Cream', white: 'White', night: 'Dark' } },
  highlight: {
    title: 'Highlight',
    names: { orange: 'Orange', red: 'Red', yellow: 'Yellow', blue: 'Blue' },
  },
};

/** The look of the app: whole themes, and below them every material by itself. */
export function Appearance() {
  const { settings, theme: effective, materials: current } = useApp();
  const [brightness, setBrightness] = useSetting(settings, themeSetting);
  const chosen = useObservable(current);
  const theme = useObservable(effective);
  const own = themeOf(chosen);

  const choose = <K extends MaterialKind>(kind: K, value: Materials[K]) =>
    settings.set(materialSettings[kind], value);

  return (
    <>
      <fieldset className="themes">
        <legend className="visually-hidden">Theme</legend>
        {themes.map(({ id, name, materials: made }) => (
          <label key={id} className="theme">
            <input
              type="radio"
              name="theme"
              checked={own?.id === id}
              onChange={() => {
                for (const kind of materialKinds) choose(kind, made[kind]);
              }}
            />
            <Sample theme={theme} materials={made} />
            {name}
          </label>
        ))}
      </fieldset>
      <p className="themes-hint">
        {own ? 'Or mix your own from these materials.' : 'This is your own mix.'}
      </p>
      {materialKinds.map((kind) => (
        <fieldset key={kind} className="settings-row materials">
          <legend className="visually-hidden">{KINDS[kind].title}</legend>
          <div aria-hidden="true">
            <span>{KINDS[kind].title}</span>
          </div>
          <div className="materials-choices">
            {materials[kind].map((value) => (
              <label key={value} className="material">
                <input
                  type="radio"
                  name={kind}
                  checked={chosen[kind] === value}
                  onChange={() => choose(kind, value)}
                />
                <i
                  data-kind={kind}
                  data-theme={theme}
                  {...attributes({ ...chosen, [kind]: value })}
                />
                {(KINDS[kind].names as Record<string, string>)[value]}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="settings-row">
        <div>
          <span>Brightness</span>
          <p>Light is easier to read in a bright room, dark in a dim one.</p>
        </div>
        <Segmented
          label="Brightness"
          value={brightness}
          onChange={setBrightness}
          options={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
        />
      </div>
    </>
  );
}

const attributes = (made: Materials) =>
  Object.fromEntries(materialKinds.map((kind) => [`data-${kind}`, made[kind]]));

/** A small workbench in these materials. */
function Sample({ theme, materials: made }: { theme: string; materials: Materials }) {
  return (
    <span className="theme-sample" data-theme={theme} {...attributes(made)} aria-hidden="true">
      <i className="theme-sample-mat" />
      <i className="theme-sample-page" />
      <i className="theme-sample-key" />
      <i className="theme-sample-lamp" />
    </span>
  );
}

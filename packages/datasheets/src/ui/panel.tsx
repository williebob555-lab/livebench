import { catalog, type PartCategory } from '@livebench/catalog';
import { useObservable } from '@livebench/ui';
import { ArrowLeft, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { searchSheets, sheetById } from '../library.ts';
import { openSheet } from '../state.ts';
import '../datasheets.css';
import { SheetPicture } from './picture.tsx';
import { Sheet } from './sheet.tsx';

const headings: Record<PartCategory, string> = {
  power: 'Power',
  passive: 'Passive parts',
  semiconductor: 'Diodes and transistors',
  integrated: 'Chips',
  electromechanical: 'Switches and controls',
  audio: 'Audio',
  instrument: 'Instruments',
};

export function SheetPanel() {
  const id = useObservable(openSheet);
  const sheet = id === null ? undefined : sheetById(id);
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    page.current?.scrollTo({ top: 0 });
  }, [id]);
  return (
    <div ref={page} className="ds-panel lb-paper">
      {sheet ? (
        <>
          <button type="button" className="ds-back" onClick={() => openSheet.set(null)}>
            <ArrowLeft aria-hidden /> All data sheets
          </button>
          <Sheet key={sheet.id} sheet={sheet} />
        </>
      ) : (
        <Library />
      )}
    </div>
  );
}

function Library() {
  const [query, setQuery] = useState('');
  const found = searchSheets(query);
  const groups = (Object.keys(headings) as PartCategory[]).flatMap((category) => {
    const items = found.filter((sheet) => sheet.category === category);
    return items.length > 0 ? [{ category, items }] : [];
  });
  return (
    <div className="ds-library">
      <h2>Data sheets</h2>
      <label className="ds-search">
        <Search aria-hidden />
        <input
          type="search"
          placeholder="A type number, or what it does"
          aria-label="Find a data sheet"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && found[0]) openSheet.set(found[0].id);
          }}
        />
      </label>
      {groups.map(({ category, items }) => (
        <section key={category}>
          <h3 className="lb-section-title">{headings[category]}</h3>
          <ul>
            {items.map((sheet) => (
              <li key={sheet.id}>
                <button type="button" onClick={() => openSheet.set(sheet.id)}>
                  <SheetPicture sheet={sheet} />
                  <span>
                    <strong>{sheet.id}</strong>
                    <small>{sheet.kind}</small>
                  </span>
                  {(!sheet.part || !catalog.get(sheet.part.type)) && (
                    <small className="ds-paper-only">Not on the bench yet</small>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {found.length === 0 && <p>No data sheet matches “{query}”.</p>}
    </div>
  );
}

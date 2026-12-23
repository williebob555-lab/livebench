import { type BenchContext, useBench } from '@livebench/module';
import { Button, useObservable } from '@livebench/ui';
import { ArrowLeft, LibraryBig } from 'lucide-react';
import { CircuitPicture } from './circuit-picture.tsx';
import { type Example, examples, shelves } from './library.ts';

export const EXAMPLES_SCREEN = 'examples.gallery';

/** On the start screen: something to play with at once. */
const FIRST = ['overdrive', 'punk', 'dimmer'];

async function open(bench: BenchContext, { document }: Example): Promise<void> {
  // An id of its own, because every copy is a circuit of its own from now on.
  const copy = { ...structuredClone(document), id: crypto.randomUUID() };
  if (await bench.startCircuit(copy)) bench.showScreen(null);
}

export function ExamplesHome() {
  const bench = useBench();
  return (
    <section>
      <h2 className="lb-section-title">Ready-made circuits</h2>
      <div className="examples-row">
        {examples
          .filter(({ id }) => FIRST.includes(id))
          .map((example) => (
            <Card key={example.id} example={example} />
          ))}
      </div>
      <Button className="examples-more" onClick={() => bench.showScreen(EXAMPLES_SCREEN)}>
        <LibraryBig aria-hidden /> All {examples.length} circuits
      </Button>
    </section>
  );
}

export function ExamplesScreen() {
  const bench = useBench();
  const circuit = useObservable(bench.circuit);
  return (
    <main className="examples">
      <header>
        <Button variant="quiet" onClick={() => bench.showScreen(null)}>
          <ArrowLeft aria-hidden /> {circuit ? 'Back to the bench' : 'Start screen'}
        </Button>
      </header>
      <div className="examples-column">
        <h1>Ready-made circuits</h1>
        <p className="examples-lead">
          They all work as they are. Open one, press Run, turn the knobs and change what you like.
          You always get a fresh copy.
        </p>
        {shelves.map((shelf) => (
          <section key={shelf.title}>
            <h2 className="lb-section-title">{shelf.title}</h2>
            <div className="examples-row">
              {shelf.examples.map((example) => (
                <Card key={example.id} example={example} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}

function Card({ example }: { example: Example }) {
  const bench = useBench();
  return (
    <button type="button" className="example" onClick={() => open(bench, example)}>
      <CircuitPicture document={example.document} />
      <strong>{example.title}</strong>
      <span>{example.summary}</span>
    </button>
  );
}

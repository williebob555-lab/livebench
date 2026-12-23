import { useBench } from '@livebench/module';
import { Switch, useObservable } from '@livebench/ui';
import { ExternalLink, TriangleAlert } from 'lucide-react';
import { Fragment, type ReactNode, useState } from 'react';
import { isOnBench } from '../library.ts';
import { curvesOf, measuredValues } from '../measured.ts';
import { explainAll } from '../state.ts';
import type { Characteristic, DataSheet, Rating } from '../types.ts';
import { Chart } from './chart.tsx';
import { PackageDrawing } from './drawing.tsx';
import { type Measure, useMeasure, usePartOnBench } from './live.ts';
import { SheetPicture } from './picture.tsx';
import { Paragraphs, Symbols, showValue } from './text.tsx';

export function Sheet({ sheet }: { sheet: DataSheet }) {
  const bench = useBench();
  const part = usePartOnBench(sheet);
  const measure = useMeasure(part);
  const explain = useObservable(bench.settings.watch(explainAll));
  const curves = curvesOf(sheet);
  return (
    <article className="ds-sheet">
      <header>
        <SheetPicture sheet={sheet} isUrgent />
        <div>
          <h2>{sheet.id}</h2>
          <strong>{sheet.kind}</strong>
          <p>{sheet.lead}</p>
        </div>
      </header>
      <p className="ds-status">
        {part ? (
          <>
            Following <strong>{part.name}</strong> on your bench.
          </>
        ) : isOnBench(sheet) ? (
          'Put one on the bench, and its readings show up here.'
        ) : (
          'The bench does not have this part yet.'
        )}
      </p>

      <Pins sheet={sheet} measure={measure} live={part !== undefined} />

      <div className="ds-explain">
        <Switch
          label="Explain every line"
          checked={explain}
          onChange={(on) => bench.settings.set(explainAll, on)}
        />
        <span aria-hidden="true">Explain every line</span>
      </div>

      {sheet.ratings.length > 0 && (
        <Section title="Limits">
          <p>Absolute maximum ratings. One moment above any of them can destroy the part.</p>
          <Ratings sheet={sheet} measure={measure} name={part?.name} explain={explain} />
        </Section>
      )}

      {sheet.truth && <Truth truth={sheet.truth} />}

      {sheet.characteristics.length > 0 && (
        <Section title="What it does">
          <p>
            What the maker promises at 25 °C, under the stated conditions. A dash means that nothing
            is promised.
          </p>
          <Characteristics sheet={sheet} explain={explain} />
        </Section>
      )}

      {curves.length > 0 && (
        <Section title="Curves">
          <p>
            Measured on the simulated {sheet.id} at 25 °C, not copied from the maker. A real one
            differs a little from any curve.
          </p>
          {curves.map((curve) => (
            <Chart
              key={curve.id}
              curve={curve}
              measure={measure}
              {...(part && { name: part.name })}
            />
          ))}
        </Section>
      )}

      {sheet.lessons.length > 0 && (
        <Section title="Using it">
          {sheet.lessons.map((lesson) => (
            <div key={lesson.title} className="ds-lesson">
              <h4>{lesson.title}</h4>
              <Paragraphs text={lesson.text} />
            </div>
          ))}
        </Section>
      )}

      <Section title="Checking a real one">
        <Paragraphs text={sheet.test} />
      </Section>

      <Section title="Sources">
        <ol className="ds-sources">
          {sheet.sources.map((source) => (
            <li key={source.url}>
              <a href={source.url} target="_blank" rel="noreferrer">
                {source.maker}: {source.title} <ExternalLink aria-hidden />
              </a>
              <small>{source.edition}</small>
            </li>
          ))}
        </ol>
      </Section>
    </article>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="lb-section-title">{title}</h3>
      {children}
    </section>
  );
}

function Pins({ sheet, measure, live }: { sheet: DataSheet; measure: Measure; live: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const reference = sheet.pins.find(({ terminal }) => terminal === lowest(sheet))?.terminal;
  return (
    <Section title="Pins">
      <PackageDrawing sheet={sheet} active={active} onPoint={setActive} />
      <p>
        <strong>{sheet.packageName}.</strong> {sheet.orientation} {sheet.fit}
      </p>
      <table className="ds-pins">
        <tbody>
          {sheet.pins.map(({ number, name, terminal, does }) => {
            const volts =
              live && terminal && reference
                ? measure({ across: [terminal, reference] })
                : undefined;
            return (
              <tr
                key={number}
                data-active={active === number ? '' : undefined}
                onPointerEnter={() => setActive(number)}
                onPointerLeave={() => setActive(null)}
              >
                <th scope="row">{number}</th>
                <td>
                  <strong>
                    <Symbols text={name} />
                  </strong>
                  <small>
                    <Symbols text={does} />
                  </small>
                </td>
                {live && (
                  <td className="ds-live">{volts !== undefined && showValue(volts, 'V')}</td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      {sheet.variants?.map(({ what, source }) => (
        <p key={what} className="ds-variant">
          <TriangleAlert aria-hidden />
          <span>
            <Symbols text={what} /> {source !== undefined && <Cite index={source} />}
          </span>
        </p>
      ))}
    </Section>
  );
}

/** The terminal that voltages are given against, as in the data sheet's own tables. */
const lowest = ({ against, pins }: DataSheet): string | undefined =>
  against ??
  ['emitter', 'source', 'cathode', 'gnd', 'common', 'v-', 'minus'].find((id) =>
    pins.some(({ terminal }) => terminal === id),
  );

const Cite = ({ index }: { index: number }) => (
  <sup className="ds-cite" title={`Source ${index + 1}`}>
    {index + 1}
  </sup>
);

function RowName({ row, cite }: { row: Rating | Characteristic; cite: boolean }) {
  return (
    <td>
      <span className="ds-row-name">
        <Symbols text={row.name} /> {row.symbol && <Symbols text={row.symbol} />}
        {cite && <Cite index={row.source ?? 0} />}
      </span>
      {row.at && (
        <small>
          <Symbols text={row.at} />
        </small>
      )}
    </td>
  );
}

/** A line of its own below the values, so that it has the whole width. */
const Meaning = ({ text, columns }: { text: string; columns: number }) => (
  <tr className="ds-meaning">
    <td colSpan={columns}>
      <Symbols text={text} />
    </td>
  </tr>
);

function Ratings({
  sheet,
  measure,
  name,
  explain,
}: {
  sheet: DataSheet;
  measure: Measure;
  name: string | undefined;
  explain: boolean;
}) {
  return (
    <table className="ds-table">
      <tbody>
        {sheet.ratings.map((rating) => {
          const now = name && rating.probe ? measure(rating.probe) : undefined;
          // The probe points the way that strains the part. The other way round is harmless here.
          const isVoltage = rating.probe && 'across' in rating.probe;
          const share =
            now === undefined ? 0 : (isVoltage ? Math.max(0, now) : Math.abs(now)) / rating.max;
          return (
            <Fragment key={rating.name}>
              <tr>
                <RowName row={rating} cite={sheet.sources.length > 1} />
                <td className="ds-limit">
                  <strong>
                    {rating.min !== undefined && `${showValue(rating.min, rating.unit)} to `}
                    {showValue(rating.max, rating.unit)}
                  </strong>
                  {now !== undefined && (
                    <span
                      className="ds-meter"
                      data-state={share > 1 ? 'over' : share > 0.8 ? 'near' : 'fine'}
                    >
                      <span style={{ width: `${Math.min(100, share * 100)}%` }} />
                      <small>
                        {name} now {showValue(now, rating.unit)}
                        {share > 1 && ', too much'}
                      </small>
                    </span>
                  )}
                </td>
              </tr>
              {explain && rating.meaning && <Meaning text={rating.meaning} columns={2} />}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

/** Whether the simulated part does something that the maker would not let pass. */
const isOutside = ({ min, max }: Characteristic, value: number | undefined) =>
  value !== undefined && (value < (min ?? value) * 0.995 || value > (max ?? value) * 1.005)
    ? ''
    : undefined;

function Characteristics({ sheet, explain }: { sheet: DataSheet; explain: boolean }) {
  const simulated = measuredValues(sheet);
  const hasSimulated = simulated.some((value) => value !== undefined);
  const cell = (value: number | undefined, unit: string) =>
    value === undefined ? '–' : showValue(value, unit);
  const someOutside = sheet.characteristics.some(
    (row, index) => isOutside(row, simulated[index]) !== undefined,
  );
  return (
    <>
      {someOutside && (
        <p className="ds-variant">
          <TriangleAlert aria-hidden />
          <span>
            The simulated part does not behave like the real one everywhere. The values outside the
            maker’s limits are marked. Trust the maker.
          </span>
        </p>
      )}
      <table className="ds-table ds-values">
        <thead>
          <tr>
            <th scope="col">Property</th>
            <th scope="col">Min</th>
            <th scope="col">Typical</th>
            <th scope="col">Max</th>
            {hasSimulated && (
              <th
                scope="col"
                title="What the part on the LiveBench bench does under the same conditions"
              >
                Simulated
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {sheet.characteristics.map((row, index) => (
            <Fragment key={`${row.name}${row.at}`}>
              <tr>
                <RowName row={row} cite={sheet.sources.length > 1} />
                <td>{cell(row.min, row.unit)}</td>
                <td>{cell(row.typ, row.unit)}</td>
                <td>{cell(row.max, row.unit)}</td>
                {hasSimulated && (
                  <td className="ds-simulated" data-outside={isOutside(row, simulated[index])}>
                    {simulated[index] !== undefined && showValue(simulated[index], row.unit)}
                  </td>
                )}
              </tr>
              {explain && row.meaning && (
                <Meaning text={row.meaning} columns={hasSimulated ? 5 : 4} />
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Truth({ truth }: { truth: NonNullable<DataSheet['truth']> }) {
  const names = truth.units.map(({ name }) => name);
  return (
    <Section title="Truth table">
      <p>
        H is a high level, L a low one, and X means that it does not matter. An arrow is the moment
        when the level rises or falls.
        {names.length > 1 &&
          ` The same table holds for each of the ${names.length}: ${names[0]} to ${names.at(-1)}.`}
      </p>
      <table className="ds-truth">
        <thead>
          <tr>
            {truth.inputs.map((name) => (
              <th key={name} scope="col">
                {name}
              </th>
            ))}
            {truth.results.map((name) => (
              <th key={name} scope="col" data-output="">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {truth.rows.map(({ inputs, results }) => (
            <tr key={inputs.join()}>
              {inputs.map((cell, index) => (
                <td key={truth.inputs[index]} data-level={cell}>
                  {cell}
                </td>
              ))}
              {results.map((cell, index) => (
                <td key={truth.results[index]} data-level={cell} data-output="">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

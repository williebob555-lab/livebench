import { useBench, useSetting } from '@livebench/module';
import { formatQuantity, useObservable } from '@livebench/ui';
import { flowDirection, showCurrent, showVoltage } from '../settings.ts';
import { useDocument, useEditor, useLive } from './hooks.ts';

/** What the colours and the motion mean right now, with their scales. */
export function Legend() {
  const editor = useEditor();
  const { settings } = useBench();
  const scales = useObservable(editor.scales);
  const [voltage] = useSetting(settings, showVoltage);
  const [current] = useSetting(settings, showCurrent);
  const [flow, setFlow] = useSetting(settings, flowDirection);
  const isLive = useLive() !== null;
  const document = useDocument();
  const isEmpty = !document || Object.keys(document.parts).length === 0;
  if (isEmpty || (!voltage && !current)) return null;
  // It holds its place until the circuit runs, so that the view is fitted around it from the start.
  return (
    <div className="ws-legend" style={isLive ? undefined : { visibility: 'hidden' }}>
      {voltage && (
        <div className="ws-legend-voltage">
          <span className="lb-reading">{formatQuantity(-scales.voltage, 'V')}</span>
          <span className="ws-ramp" />
          <span className="lb-reading">
            +{formatQuantity(scales.voltage, 'V')}
            {scales.isExceeded && ' or more'}
          </span>
        </div>
      )}
      {current && (
        <button
          type="button"
          className="ws-legend-current"
          title="Click to swap between conventional current and electrons"
          onClick={() => setFlow(flow === 'conventional' ? 'electrons' : 'conventional')}
        >
          <span className="ws-flow" aria-hidden="true" />
          {flow === 'conventional' ? 'Current' : 'Electrons'}, fastest at
          <span className="lb-reading">{formatQuantity(scales.current, 'A')}</span>
        </button>
      )}
    </div>
  );
}

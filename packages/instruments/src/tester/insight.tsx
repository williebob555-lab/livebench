import { useBench } from '@livebench/module';
import { Button, useObservable } from '@livebench/ui';
import { testerOf } from './tester.ts';
import { describe } from './words.ts';

/** In the inspector: what the tester found, in words. */
export function TesterInsight({ partId }: { partId: string }) {
  const tester = testerOf(useBench(), partId);
  const finding = useObservable(tester.finding);
  const isTesting = useObservable(tester.isTesting);
  const result = finding && describe(finding, tester.used);
  return (
    <div className="lb-insight">
      <Button onClick={() => tester.press()} disabled={isTesting}>
        {isTesting ? 'Testing' : 'Test the part'}
      </Button>
      {result && (
        <>
          <h3>{result.title}</h3>
          <p>{result.text}</p>
        </>
      )}
    </div>
  );
}

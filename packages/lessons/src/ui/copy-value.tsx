import { useBench } from '@livebench/module';
import { Tooltip } from '@livebench/ui';
import { type ReactNode, useEffect, useRef, useState } from 'react';

function useCopy(text: string) {
  const { valueInHand } = useBench();
  const [isCopied, setCopied] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const copy = async () => {
    // In characters that every other program understands.
    const plain = text.replace(/[\u00a0\u202f]/g, ' ').replaceAll('\u2212', '-');
    // The next click can come before the clipboard is written.
    valueInHand.copy(plain, 'page');
    await navigator.clipboard.writeText(plain);
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1500);
  };
  return { isCopied, copy };
}

function CopyTooltip({ isCopied, children }: { isCopied: boolean; children: ReactNode }) {
  const [isExplained, setExplained] = useState(false);
  return (
    <Tooltip
      title={isCopied ? 'Copied' : 'Copy'}
      description="Click here and then where it goes in the notepad."
      side="top"
      open={isExplained}
      onOpenChange={setExplained}
    >
      {children}
    </Tooltip>
  );
}

/** A value in the text, such as '3 kΩ'. A click copies it for the notepad. */
export function CopyValue({ text }: { text: string }) {
  const { isCopied, copy } = useCopy(text);
  return (
    <CopyTooltip isCopied={isCopied}>
      {/* Not a stop for the Tab key: there are many, and typing the number is as quick. */}
      <button
        type="button"
        className="lesson-value"
        tabIndex={-1}
        data-copied={isCopied || undefined}
        onClick={copy}
      >
        {text}
      </button>
    </CopyTooltip>
  );
}

/** The same inside a `text` of a picture. */
export function CopyValueInFigure({ text }: { text: string }) {
  const { isCopied, copy } = useCopy(text);
  return (
    <CopyTooltip isCopied={isCopied}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a picture is one thing to a screen reader, and the text beside it has the same values as buttons */}
      <tspan className="figure-value" data-copied={isCopied || undefined} onClick={copy}>
        {text}
      </tspan>
    </CopyTooltip>
  );
}

/** What is still asked for stands there as '?'. */
export function FigureValue({ text, isCopyable }: { text: string; isCopyable: boolean }) {
  return isCopyable && !text.includes('?') ? <CopyValueInFigure text={text} /> : text;
}

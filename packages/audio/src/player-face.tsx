import { catalog } from '@livebench/catalog';
import { useBench } from '@livebench/module';
import { Button, IconButton } from '@livebench/ui';
import { Repeat } from 'lucide-react';
import { ClipView } from './clip-view.tsx';
import { Face, FullScaleField } from './face.tsx';
import { Tape } from './tape.tsx';
import { usePart } from './use-part.ts';

/** An audio file player on the bench. It has no play button: the circuit's time is its tape. */
export function PlayerFace({ partId }: { partId: string }) {
  const { chooseFile } = useBench();
  const controls = usePart(partId);
  if (!controls) return null;
  const { part, values, set } = controls;
  const path = String(values.file);
  const repeat = values.repeat === true;

  const choose = async () => {
    const param = catalog.get(part.type)?.params.find((param) => param.kind === 'file');
    if (!param) return;
    const chosen = await chooseFile({
      title: `Choose a recording for ${part.name}`,
      fileType: param.fileType,
      extensions: param.extensions,
    });
    if (chosen) set('recording', param.id, chosen);
  };
  return (
    <Face
      controls={controls}
      title="Audio file"
      body={<Tape partId={partId} path={path} repeat={repeat} />}
      subtitle={path && fileName(path)}
      actions={
        <>
          <IconButton
            title="Repeat"
            description="Starts again from the beginning when the recording ends."
            aria-pressed={repeat}
            onClick={() => set('repeat', 'repeat', !repeat)}
          >
            <Repeat />
          </IconButton>
          <Button onClick={choose}>{path ? 'Change' : 'Choose'}</Button>
        </>
      }
    >
      <div className="audio-message">
        <ClipView partId={partId} path={path} repeat={repeat} />
      </div>
      <FullScaleField controls={controls} />
    </Face>
  );
}

const fileName = (path: string): string => path.split(/[\\/]/).at(-1) ?? path;

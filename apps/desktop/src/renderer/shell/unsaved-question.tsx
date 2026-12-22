import { Button, Dialog, useObservable } from '@livebench/ui';
import { useApp } from './shell.tsx';

export function UnsavedQuestion() {
  const question = useObservable(useApp().session.question);
  if (!question) return null;
  return (
    <Dialog
      title={`Save changes to "${question.title}"?`}
      description="Changes since the last save are lost if you do not save them."
      onClose={() => question.answer('cancel')}
      actions={
        <>
          <Button variant="quiet" onClick={() => question.answer('cancel')}>
            Cancel
          </Button>
          <Button onClick={() => question.answer('discard')}>Do not save</Button>
          <Button variant="primary" autoFocus onClick={() => question.answer('save')}>
            Save
          </Button>
        </>
      }
    />
  );
}

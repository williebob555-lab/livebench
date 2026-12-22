import { HoldNotice } from './hold-notice.tsx';
import { InputSection } from './input-section.tsx';
import { OutputSection } from './output-section.tsx';
import { TimingSection } from './timing-section.tsx';

/** Everything about this computer's sound that belongs to no single part on the bench. */
export function SoundSettings() {
  return (
    <div className="audio-settings">
      <HoldNotice />
      <OutputSection />
      <InputSection />
      <TimingSection />
    </div>
  );
}

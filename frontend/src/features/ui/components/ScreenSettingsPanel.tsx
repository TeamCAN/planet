import { useState } from 'react';
import GraphicsSettingsPanel from '@/features/graphic/settings/GraphicsSettingsPanel';
import RearViewSettingsPanel from './RearViewSettingsPanel';
import MobileFullscreenSetting from './MobileFullscreenSetting';

export default function ScreenSettingsPanel() {
  const [section, setSection] = useState<'quality' | 'rearView'>('quality');
  return <>
    <div className="screen-settings__tabs" role="tablist" aria-label="화면 하위 설정">
      <button type="button" role="tab" aria-selected={section === 'quality'} onClick={() => setSection('quality')}>화면 품질</button>
      <button type="button" role="tab" aria-selected={section === 'rearView'} onClick={() => setSection('rearView')}>백미러</button>
    </div>
    {section === 'quality' ? <><MobileFullscreenSetting /><GraphicsSettingsPanel /></> : <RearViewSettingsPanel />}
  </>;
}

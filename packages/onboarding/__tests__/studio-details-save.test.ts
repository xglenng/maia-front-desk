import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('Guided studio details use one form for Save and Continue', () => {
  const wizard = readFileSync('app/onboarding/readiness-panel.tsx', 'utf8');
  const details = readFileSync('app/settings/studio/studio-settings.tsx', 'utf8');

  assert.match(wizard, /type="submit" form="studio-config-form" value="save"/);
  assert.match(wizard, /type="submit" form="studio-config-form" value="continue"/);
  assert.match(details, /id="studio-config-form" noValidate onSubmit=\{saveConfiguration\}/);
  assert.match(details, /if \(guidedProfile && locationChanged\) await persistLocation\(\);[\s\S]*?onSaved\?\.\(intent\)/);
  assert.match(details, /!guidedProfile && <button type="button" onClick=\{\(\) => void saveLocation\(\)\}/);
});

test('Guided scheduling saves modified hours before continuing and offers website setup as the primary action', () => {
  const wizard = readFileSync('app/onboarding/readiness-panel.tsx', 'utf8');
  const scheduling = readFileSync('app/settings/scheduling/setup-content.tsx', 'utf8');
  const editor = readFileSync('components/bookable-hours-dialog.tsx', 'utf8');

  assert.match(scheduling, /embedded && data\.provider === 'MAIA' && <BookableHoursEditor/);
  assert.match(editor, /id=\{inline \? 'guided-bookable-hours'/);
  assert.match(wizard, /if\(save&&\(studioTask\|\|screen\.id==='scheduling'\)&&embeddedDirty\.current&&!saved\)/);
  assert.match(wizard, /websiteReady && !actionsDisabled && <a className=\{styles\.primary\} href=\{websiteSetupHref\}>Start website setup<\/a>/);
});

test('Guided receptionist starters preserve saved text and apply only to the selected provider', () => {
  const wizard = readFileSync('app/onboarding/readiness-panel.tsx', 'utf8');
  const details = readFileSync('app/settings/studio/studio-settings.tsx', 'utf8');
  assert.match(details, /bio: artist\.bio \?\?/);
  assert.match(details, /receptionistGreeting: artist\.receptionistGreeting \?\? \(aiReplies/);
  assert.match(details, /receptionistInstructions: artist\.receptionistInstructions \?\? \(aiReplies/);
  assert.match(details, /guidedReceptionist && activeArtist\?\.artistId === artist\.artistId \? activeArtist : artist/);
  assert.match(details, /aria-describedby=\{\x60permission-\$\{key\}-help\x60\}/);
  assert.match(wizard, /const footerSave = screen\.id === 'studio_profile' \|\| screen\.id === 'receptionist'/);
});

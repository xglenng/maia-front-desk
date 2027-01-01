import test from 'node:test';
import assert from 'node:assert/strict';
import {industryOptions} from '../../onboarding/industry';
import {nativeDefinition} from '../forms';
import {buildIndustryIntake,industryIntakeTemplates} from '../industry-intake';

test('every Maia industry has an editable and valid intake template', () => {
  assert.deepEqual(industryIntakeTemplates.map(item=>item.industry),industryOptions.map(item=>item.value));
  const labels=new Set<string>();
  for(const {industry} of industryIntakeTemplates) {
    const draft=buildIndustryIntake(industry);
    assert.equal(nativeDefinition.safeParse(draft).success,true);
    labels.add(draft.fields[0].label);
  }
  assert.equal(labels.size,industryOptions.length);
});

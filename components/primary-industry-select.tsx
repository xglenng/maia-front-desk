'use client';

import type { CSSProperties } from 'react';
import { industry, industryOptions, type Industry } from '@/packages/onboarding/industry';

export function PrimaryIndustrySelect({ value, onChange, style }: {
  value: Industry | '';
  onChange: (value: Industry | '') => void;
  style?: CSSProperties;
}) {
  return (
    <select required value={value} style={style} onChange={event => {
      const selected = industry.safeParse(event.target.value);
      onChange(selected.success ? selected.data : '');
    }}>
      <option value="">Choose your industry</option>
      {industryOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  );
}

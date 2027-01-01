'use client';

import { useState } from 'react';
import NativeFields from '../waiver/native-fields';
import SignaturePad from '../waiver/signature-pad';
import type { RequestField } from '@/packages/waivers/request-forms';

export default function ClientFormPreview({ name, body, fields, logoUrl, request, minor }: {
  name: string;
  body: string;
  fields: RequestField[];
  logoUrl: string | null;
  request: boolean;
  minor: boolean;
}) {
  const [device, setDevice] = useState<'mobile' | 'web'>('web');
  return <>
    <div className="forms-device-switch" role="group" aria-label="Preview size">
      <button type="button" aria-pressed={device === 'mobile'} onClick={() => setDevice('mobile')}>Mobile</button>
      <button type="button" aria-pressed={device === 'web'} onClick={() => setDevice('web')}>Web</button>
    </div>
    <div className="forms-preview-stage">
      <article className={`forms-preview-sheet forms-preview-${device}`}>
        {logoUrl && <img src={logoUrl} alt="Studio logo" />}
        <h3>{name.trim() || 'Untitled form'}</h3>
        {body && <p>{body}</p>}
        <NativeFields fields={fields} answers={{}} onChange={() => {}} disabled />
        {!request && <div className="live-signature">
          <label>{minor ? 'Parent or legal guardian’s full legal name' : 'Full legal name'}<input disabled /></label>
          <h4>Signature</h4>
          <SignaturePad value={null} onChange={() => {}} disabled />
          <label className="live-agreement"><input type="checkbox" disabled /> I agree that the drawing above is my electronic signature.</label>
        </div>}
        <button type="button" disabled>{request ? 'Submit request' : 'Sign form'}</button>
      </article>
    </div>
  </>;
}

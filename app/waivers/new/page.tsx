"use client";

import {websiteSetupHref} from '@/packages/onboarding/website-setup-policy';
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import NativeEditor from "../native-editor";
import { setupReturnHref } from "@/packages/onboarding/wizard";
import "../waivers.css";

type BuilderSetup = { studioBrand?: string; services: {id:string;name:string;artistId:string}[]; currentArtist: { id: string; name: string } | null; artistProfileCount: number; studioLogoAssetId: string | null; studioLogoAvailable: boolean };

export default function NewConsentFormPage() {
  const router = useRouter();
  const [setup, setSetup] = useState<BuilderSetup | null>(null);
  const [importText, setImportText] = useState(false);
  const [error, setError] = useState("");
  const [websiteSetup,setWebsiteSetup]=useState(false);
  const [initialPurpose, setInitialPurpose] = useState<'CONSENT'|'REQUEST'|undefined>();
  useEffect(() => {
    const controller = new AbortController();
    const query=new URLSearchParams(window.location.search);
    setWebsiteSetup(query.get('websiteSetup')==='1');
    const setup = query.get('setup');
    setImportText(query.get('start') === 'import');
    setInitialPurpose(setup==='consent'?'CONSENT':setup==='request'?'REQUEST':undefined);
    async function load() {
      try {
        const response = await fetch("/api/waiver-integrations", { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "Unable to load form builder.");
        setSetup(data);
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Unable to load form builder.");
      }
    }
    void load();
    return () => controller.abort();
  }, []);
  return <main className="waiver-admin forms-builder-page">
    <header><a href={websiteSetup?websiteSetupHref:'/waivers'}>{websiteSetup?'← Return to website setup':'← Current forms'}</a><h1>{websiteSetup?'Prepare a request form':'Create a form'}</h1><p>{websiteSetup?'Review an editable request template and save an unpublished draft.':'Create a consent or request form, preview it, and choose how it’s shared.'}</p></header>
    {error && <p role="alert" className="waiver-notice">{error} <button onClick={() => window.location.reload()}>Try again</button></p>}
    {!setup && !error && <p role="status">Loading form builder…</p>}
    {setup && <section className="waiver-section native-create"><NativeEditor guided={!websiteSetup} importText={importText} services={setup.services} draftRequest={websiteSetup} initialPurpose={initialPurpose} currentArtist={setup.currentArtist} artistProfileCount={setup.artistProfileCount} studioBrand={setup.studioBrand || ""} studioLogoAssetId={setup.studioLogoAssetId} studioLogoAvailable={setup.studioLogoAvailable} busy={false} onSaved={async purpose => { const query=new URLSearchParams(window.location.search);
        router.push(query.get('websiteSetup')==='1'?websiteSetupHref:query.has('onboardingStep')?setupReturnHref(query.get('onboardingStep'),'payments',query.get('onboardingItem')):`/waivers?created=${purpose==='REQUEST'?'request':'1'}`); }} /></section>}
  </main>;
}

import {BRAND_ASSET_ROOT} from '@/app/brand-assets';

function escapeHtml(value:string){
 return value.replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]!));
}

/** Presentation only; token creation, account checks, and expiry remain server-owned. */
export function verificationEmail(verificationUrl:string){
 const url=new URL(verificationUrl);
 if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/verify-email')throw Error('Invalid verification email URL');
 const href=escapeHtml(url.href),logo=escapeHtml(new URL(`${BRAND_ASSET_ROOT}/icon-180.png`,url.origin).href);
 const subject='Verify your Maia studio email';
 const text=`Verify your email to start your 30-day Maia trial. No card required.\n\n${url.href}\n\nFor the smoothest setup, open this link in the browser where you signed up. Using another browser? Verify there, then sign in with the same email address.\n\nThis link expires in 30 minutes and can be used once. If you did not create this studio, ignore this email.`;
 const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${subject}</title></head>
<body style="margin:0;background:#f7f5f2;color:#262320;font-family:Arial,Helvetica,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">Confirm your email to start your 30-day trial. No card required.</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f7f5f2"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border:1px solid #e8e2dd;border-radius:24px"><tr><td style="padding:32px 24px">
<table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="padding-right:12px"><img src="${logo}" width="56" height="56" alt="Maia logo" style="display:block;border:0;border-radius:14px"></td><td style="font-size:24px;font-weight:bold;color:#262320">Maia<br><span style="font-size:13px;font-weight:normal;color:#6c655f">Your front desk, with a little help.</span></td></tr></table>
<p style="margin:28px 0 14px;font-size:13px;font-weight:bold;letter-spacing:1px;color:#6751a4">LET’S GET YOU STARTED</p>
<h1 style="margin:0 0 16px;font-size:30px;line-height:1.2;color:#262320">Your studio starts here.</h1>
<p style="margin:0 0 24px;font-size:16px;line-height:1.6">Confirm your email to unlock your selected plan for <strong>30 days free</strong>. No card required.</p>
<table role="presentation" cellspacing="0" cellpadding="0"><tr><td bgcolor="#ff9f8f" style="border-radius:999px;text-align:center"><a href="${href}" style="display:inline-block;padding:16px 26px;font-size:16px;font-weight:bold;line-height:1.4;color:#262320;text-decoration:none;border-radius:999px">Verify email</a></td></tr></table>
<p style="margin:20px 0 0;font-size:14px;line-height:1.6;color:#6c655f">This link expires in 30 minutes and can be used once.</p>
<div style="margin:24px 0;padding:16px;background:#f3effc;border-radius:12px;font-size:14px;line-height:1.6;color:#51466c">For the smoothest setup, open this link in the browser where you signed up. Using another browser? Verify there, then sign in with the same email address.</div>
<p style="margin:0 0 8px;font-size:14px;line-height:1.6;color:#6c655f">Button not working? Copy this link into your browser:</p>
<p style="margin:0;font-size:13px;line-height:1.6;word-break:break-all;overflow-wrap:anywhere"><a href="${href}" style="color:#6751a4;text-decoration:underline;word-break:break-all">${href}</a></p>
</td></tr></table><p style="max-width:520px;margin:20px auto 0;font-size:13px;line-height:1.6;color:#6c655f">If you did not create this studio, you can ignore this email.<br>Maia Front Desk · Gavakata Software LLC</p>
</td></tr></table></body></html>`;
 return {subject,html,text};
}

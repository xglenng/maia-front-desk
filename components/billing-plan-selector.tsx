'use client';
import {BILLING_PLANS,BILLING_TRIAL_DAYS,AI_ADDON_MONTHLY_CENTS,AI_ADDON_REPLIES,monthlyTotal,type PlanId} from '@/packages/billing/plans';
import './billing-plan-selector.css';
export default function BillingPlanSelector({value,onChange,disabled=false,onContinue,aiAddon=false,onAiAddonChange,trialAvailable=true}:{trialAvailable?:boolean;value:PlanId;onChange:(plan:PlanId)=>void;disabled?:boolean;onContinue?:(plan:PlanId)=>void;aiAddon?:boolean;onAiAddonChange?:(enabled:boolean)=>void}){
 return <fieldset className="billing-plan-selector" disabled={disabled}><legend>Choose your plan</legend>
  <p className="billing-trial-intro">{trialAvailable?`Try your selected plan free for ${BILLING_TRIAL_DAYS} days. No card required.`:'Choose your monthly subscription. Your existing trial end date stays the same.'}</p>
  <div className="billing-plan-grid">{BILLING_PLANS.map(plan=>{const addedAi=value===plan.id&&aiAddon&&plan.aiReplies===0;const total=monthlyTotal(plan.id,addedAi);return <article key={plan.id} className={`billing-plan-card${value===plan.id?' billing-plan-selected':''}`}>
   <label className="billing-plan-name"><input type="radio" name="maia-plan" value={plan.id} checked={value===plan.id} onChange={()=>onChange(plan.id)}/><strong>{plan.name}</strong></label>
   <p className="billing-plan-description">{plan.description}</p>
   <div className="billing-plan-price">{trialAvailable&&<s aria-label={`Regular price $${total/100} per month`}>${total/100}</s>}<span>{trialAvailable?'$0':'$'+total/100}<small>/month</small></span></div>
   {trialAvailable&&<><p className="billing-trial-caption">For the first {BILLING_TRIAL_DAYS} days</p><p className="billing-renewal">Then <strong>${total/100}/month</strong> · USD, if you subscribe</p></>}
   {plan.aiReplies===0&&<label className="billing-ai-addon"><input type="checkbox" aria-label={`Add AI to ${plan.name} for $50 per month after trial`} checked={addedAi} onChange={event=>{onChange(plan.id);onAiAddonChange?.(event.target.checked);}}/>Add Maia AI · +${AI_ADDON_MONTHLY_CENTS/100}/month after trial</label>}
   {plan.aiReplies>0&&<div className="billing-ai-addon billing-ai-included"><span aria-hidden="true">✓</span>Maia AI included</div>}
   {addedAi&&<p className="billing-addon-summary">${plan.monthlyCents/100} plan + ${AI_ADDON_MONTHLY_CENTS/100} AI after your trial.</p>}
   <button type="button" className="billing-plan-cta" onClick={()=>{onChange(plan.id);if(plan.aiReplies>0)onAiAddonChange?.(false);onContinue?.(plan.id);}}>{trialAvailable?`Start ${BILLING_TRIAL_DAYS}-day free trial`:'Continue with this plan'}<span className="billing-sr-only"> — {plan.name}</span></button>
   <details className="billing-plan-details" open><summary>What you get</summary><ul>{plan.features.map(feature=><li key={feature}><span aria-hidden="true">✓</span>{feature}</li>)}<li><span aria-hidden="true">✓</span>{plan.smsSegments.toLocaleString('en-US')} SMS segments/month</li>{(plan.aiReplies>0||addedAi)&&<li><span aria-hidden="true">✓</span>{(plan.aiReplies||AI_ADDON_REPLIES).toLocaleString('en-US')} AI replies/month</li>}</ul></details>
   {!plan.consentForms&&<p className="billing-plan-exclusion">Consent forms require Professional or Premium.</p>}
  </article>;})}</div>
  <p className="billing-offer-terms">New studios receive a 30-day trial after email verification. No card is required to start, and you will not be charged unless you choose to subscribe. Adding a card authorizes the monthly subscription shown at Stripe checkout, starting no earlier than your trial end date. Payment processing fees are separate. Long texts can use multiple SMS segments. An AI reply sent by SMS uses both allowances.</p>
 </fieldset>;
}

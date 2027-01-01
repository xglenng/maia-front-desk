import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {hasStudioSidebar,isStudioMorePage} from '../../../components/studio-sidebar-paths';
// Next supplies the automatic JSX runtime and CSS handling; mirror those boundaries for server-render regression checks.
(globalThis as typeof globalThis & {React:typeof React}).React=React;
const cssLoader=require.extensions['.css'];
require.extensions['.css']=module=>{module.exports={};};
const {default:Invoices}=require('../../../app/invoices/page') as typeof import('../../../app/invoices/page');
const {default:InvoicePaymentIntro}=require('../../../components/invoice-payment-intro') as typeof import('../../../components/invoice-payment-intro');
const {StudioSidebar}=require('../../../components/studio-navigation') as typeof import('../../../components/studio-navigation');
if(cssLoader)require.extensions['.css']=cssLoader;else delete require.extensions['.css'];

test('invoice loading does not flash the payment setup introduction',()=>{
  const html=renderToStaticMarkup(React.createElement(Invoices));
  assert.match(html,/Loading invoices/);
  assert.match(html,/aria-busy="true"/);
  assert.doesNotMatch(html,/Get paid with simple invoicing|Set up payments|Payment made simple/);
});
test('invoice pages keep studio navigation while public payment routes stay outside it',()=>{
  for(const path of ['/invoices','/invoices/example','/settings/payments','/waivers'])assert.equal(hasStudioSidebar(path),true,path);
  for(const path of ['/invoice/example','/invoices-public','/a/example','/book/studio/form','/login'])assert.equal(hasStudioSidebar(path),false,path);
});
test('invoice navigation identifies the current page and preserves draft mode',()=>{
 const html=renderToStaticMarkup(React.createElement(StudioSidebar,{owner:true,artistId:'synthetic',artist:{displayName:'Synthetic',aiMode:'DRAFT'},organizationName:'Synthetic Studio',artists:[],loading:false,aiReplies:true,path:'/invoices',onArtistChange:()=>{}}));
 assert.match(html,/href="\/invoices"[^>]*aria-current="page"/);
 assert.match(html,/Draft mode/);
 assert.match(html,/aria-label="Calendar"/);
});

test('confirmed invoice setup keeps the shared app chrome visible',()=>{
 const html=renderToStaticMarkup(React.createElement(InvoicePaymentIntro,{loading:false,error:'',retry:()=>{}}));
 assert.match(html,/Set up payments/);
 assert.doesNotMatch(html,/class="flow-surface"/);
});

for(const path of ['/checkout','/inbox','/items','/transactions']) {
 test(`${path} retains shared navigation and highlights its current link`,()=>{
  assert.equal(hasStudioSidebar(path),true);
  assert.equal(hasStudioSidebar(path+'/details'),true);
  assert.equal(hasStudioSidebar(path+'-public'),false);
  const html=renderToStaticMarkup(React.createElement(StudioSidebar,{owner:true,artistId:'synthetic',artist:{displayName:'Synthetic',aiMode:'DRAFT'},organizationName:'Synthetic Studio',artists:[],loading:false,aiReplies:true,path,onArtistChange:()=>{}}));
  const links=Array.from(html.matchAll(/<a [^>]+>/g),match=>match[0]);
  const active=links.filter(link=>link.includes('aria-current="page"'));
  assert.equal(active.length,1);
  assert.ok(active[0].includes(`href="${path}`));
  assert.match(html,/Draft mode/);
 });
}

test('primary mobile destinations do not also highlight More',()=>{
 for(const path of ['/checkout','/checkout/details','/inbox','/inbox/details'])assert.equal(isStudioMorePage(path),false,path);
 for(const path of ['/items','/transactions','/invoices','/settings/payments'])assert.equal(isStudioMorePage(path),true,path);
});

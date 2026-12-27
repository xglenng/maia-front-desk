import test from 'node:test';
import assert from 'node:assert/strict';
import {contrastingInk,websiteColors,websiteDesignSchema,websiteDesignStyle,defaultWebsiteDesign} from '../website-design';
import {generateWebsiteDesign} from '../website-design-generation';
test('website designs constrain colors and generated style to safe finite values',()=>{
 assert.equal(websiteColors.safeParse([]).success,false);assert.equal(websiteColors.safeParse(['#abc']).success,false);assert.equal(websiteColors.safeParse(['#000000','#ffffff','#123456','#abcdef']).success,false);
 assert.equal(websiteDesignSchema.safeParse({...defaultWebsiteDesign,layout:'<script>'}).success,false);assert.equal(websiteDesignSchema.safeParse({...defaultWebsiteDesign,html:'unsafe'}).success,false);
 assert.equal(contrastingInk('#ffffff'),'#000000');assert.equal(contrastingInk('#000000'),'#ffffff');
 for(const color of ['#ff0000','#00ff00','#0000ff','#777777','#ffee00'])assert.match(contrastingInk(color),/^#(?:000000|ffffff)$/);
 const variables=websiteDesignStyle({...defaultWebsiteDesign,colors:['#000000']});assert.equal(variables['--site-background'],'#f7f4ef');assert.equal(variables['--site-accent'],'#000000');
});
test('AI website generation receives public preferences and cannot change the selected palette or emit markup',async()=>{
 const colors=['#123456','#ffffff'];let called=0;
 const result=await generateWebsiteDesign({businessName:'Synthetic Massage',industries:['MASSAGE'],colors,ideas:'Calm and spacious'},async(system,prompt)=>{called++;assert.ok(system.includes('untrusted'));assert.ok(system.includes('ORIGINAL'));assert.deepEqual(JSON.parse(prompt).industries,['MASSAGE']);return JSON.stringify({layout:'minimal',typography:'sans',alignment:'center',corners:'soft'});});
 assert.equal(called,1);assert.deepEqual(result.colors,colors);assert.equal(result.layout,'minimal');
 await assert.rejects(generateWebsiteDesign({businessName:'Test',industries:[],colors,ideas:''},async()=>'<html>Unsafe</html>'));
 await assert.rejects(generateWebsiteDesign({businessName:'Test',industries:[],colors,ideas:''},async()=>JSON.stringify({...result,colors:['#000000']})));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { publicBookingTarget, publicSiteIndustry } from '../public-site-policy';

test('website copy and forms follow each selected industry', () => {
  for (const [selection, type, text] of [['TATTOO','TATTOO_REQUEST','piece'], ['PIERCING','PIERCING_REQUEST','detail'], ['HAIR','HAIR_REQUEST','look'], ['NAILS','NAILS_REQUEST','set'], ['ESTHETICS','ESTHETICS_REQUEST','you'],['BARBER','BARBER_REQUEST','cut'],['MASSAGE','MASSAGE_REQUEST','unwind']]) {
    const site = publicSiteIndustry([selection]);
    assert.deepEqual(site.requestTypes, [type]);
    assert.match(site.headline.join(' '), new RegExp(text));
  }
});
test('multi-specialty sites combine matching forms without adding other industries', () => {
  const site = publicSiteIndustry(['NAILS', 'HAIR', 'NAILS']);
  assert.deepEqual(new Set(site.requestTypes), new Set(['HAIR_REQUEST', 'NAILS_REQUEST']));
  assert.equal(site.specialties, 'Hair · Nails');
  assert.equal(site.headline[0], 'Your next appointment.');
});
test('legacy sites retain tattoo/piercing while Other stays generic', () => {
  assert.deepEqual(new Set(publicSiteIndustry([]).requestTypes), new Set(['TATTOO_REQUEST', 'PIERCING_REQUEST']));
  assert.deepEqual(publicSiteIndustry(['OTHER']).requestTypes,['GENERAL_REQUEST']);
  for (const selection of [['unknown']]) {
    assert.deepEqual(publicSiteIndustry(selection).requestTypes, []);
    assert.equal(publicSiteIndustry(selection).specialties, '');
  }
});

test('barbering and massage use their own public labels and do not suggest body art forms',()=>{
 assert.equal(publicSiteIndustry(['BARBER']).specialties,'Barbering');
 assert.equal(publicSiteIndustry(['MASSAGE']).specialties,'Massage therapy');
 assert.equal(publicSiteIndustry(['BARBER']).headline[0],'Your next cut.');
 assert.deepEqual(publicSiteIndustry(['MASSAGE']).requestTypes,['MASSAGE_REQUEST']);
});

test('Book now links directly to the only industry form or lets clients choose', () => {
  const nails = { id: 'nails', type: 'NAILS_REQUEST' };
  const hair = { id: 'hair', type: 'HAIR_REQUEST' };
  const general = { id: 'general', type: 'GENERAL_REQUEST' };
  assert.equal(publicBookingTarget([nails]), '#request-nails');
  assert.equal(publicBookingTarget([general]), '#request-general');
  assert.equal(publicBookingTarget([general, nails]), '#request-nails');
  assert.equal(publicBookingTarget([nails, hair]), '#requests');
});

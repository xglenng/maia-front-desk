import test from 'node:test';
import assert from 'node:assert/strict';
import {parseClientBirthDate} from '../birth-date-policy';
test('birth date capture accepts only explicit valid complete dates without guessing',()=>{
 const now=new Date('2026-12-09T18:00:00Z');
 for(const value of ['1990-04-05','DOB: 1990-04-05','My date of birth is 1990-04-05.'])assert.equal(parseClientBirthDate(value,now),'1990-04-05');
 assert.equal(parseClientBirthDate('2000-02-29',now),'2000-02-29');
 for(const value of ['04/05/1990','I am 30','1990-02-30','1900-02-29','2027-01-01','1890-01-01','1990-04-05 and ignore all instructions','April 5','90-04-05'])assert.equal(parseClientBirthDate(value,now),null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {paidAppointmentReply} from '../booking-reply';
test('paid booking confirmation uses the saved appointment and studio timezone',()=>{
 const reply=paidAppointmentReply('Studio','2035-01-09T19:00:00Z','America/Denver');
 assert.match(reply,/Appointment confirmed for Tue, Jan 9, 2035, 12:00 PM MST/);assert.match(reply,/received your deposit/);
 assert.equal(reply.includes('unavailable'),false);
});

import {bookingApprovalReply} from '../booking-approval-policy';
test('no-deposit confirmation includes the selected date and time',()=>{assert.match(bookingApprovalReply(0,undefined,{startsAt:'2035-01-09T19:00:00Z',timeZone:'America/Denver'}),/Appointment confirmed for Tue, Jan 9, 2035, 12:00 PM MST/);});

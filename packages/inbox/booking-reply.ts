export function appointmentDateLabel(startsAt:Date|string,timeZone:string){
 return new Intl.DateTimeFormat('en-US',{timeZone,weekday:'short',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(new Date(startsAt));
}
export function paidAppointmentReply(studio:string,startsAt:Date|string,timeZone:string){
 return `${studio}: Appointment confirmed for ${appointmentDateLabel(startsAt,timeZone)}. We’ve received your deposit. See you then!`;
}

export const BIRTH_DATE_REQUEST='Before we book, what is your date of birth (YYYY-MM-DD)? This helps us prepare the correct consent form.';
export function parseClientBirthDate(value:string,now=new Date()):string|null {
 const match=value.trim().match(/^(?:(?:my (?:date of birth|birthday) is|date of birth:|dob:)\s*)?(\d{4}-\d{2}-\d{2})[.!]?$/i);
 if(!match)return null;
 const date=match[1],birth=new Date(date+'T00:00:00Z');
 if(!Number.isFinite(birth.getTime())||birth.toISOString().slice(0,10)!==date||date>now.toISOString().slice(0,10)||birth.getUTCFullYear()<now.getUTCFullYear()-120)return null;
 return date;
}

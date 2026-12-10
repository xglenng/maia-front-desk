/** Preserve the studio path and known preview parameters on the branded origin. */
export function studioWebsiteUrl(origin:string,slug:string,params:URLSearchParams=new URLSearchParams()){
 const base=new URL(origin);
 if(base.username||base.password||(base.protocol!=='https:'&&!(base.protocol==='http:'&&['localhost','127.0.0.1'].includes(base.hostname))))throw Error('A secure studio website origin is required.');
 const url=new URL(`/a/${encodeURIComponent(slug)}`,base.origin);
 for(const key of ['from','setupStep','setupItem']){const value=params.get(key);if(value&&/^[a-z-]{1,40}$/.test(value))url.searchParams.set(key,value);}
 return url.toString();
}

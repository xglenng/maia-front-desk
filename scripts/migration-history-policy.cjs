const {readFileSync}=require('node:fs');const {createHash}=require('node:crypto');const {resolve}=require('node:path');
const root=resolve(__dirname,'..');
const entries=JSON.parse(readFileSync(resolve(root,'packages/db/drizzle/meta/_journal.json'))).entries;
const manifest=JSON.parse(readFileSync(resolve(root,'packages/db/migration-history/manifest.json')));
const hash=buffer=>createHash('sha256').update(buffer).digest('hex');
const migrationHash=entry=>hash(readFileSync(resolve(root,'packages/db/drizzle',entry.tag+'.sql')));
function validateHistory(rows){
 if(!rows.length||rows.length>entries.length)throw Error('Missing or unknown migration history');
 const legacy=[];
 rows.forEach((row,index)=>{
  const entry=entries[index];
  if(Number(row.created_at)!==entry.when)throw Error('Migration history has a gap, duplicate or unexpected order');
  if(row.hash===migrationHash(entry))return;
  const known=manifest[entry.tag];
  if(!known||row.hash!==known.sha256||hash(readFileSync(resolve(root,known.file)))!==known.sha256)throw Error('Unknown migration hash: '+entry.tag);
  legacy.push(entry.tag);
 });
 return {latest:entries[rows.length-1],legacy};
}
module.exports={root,entries,manifest,migrationHash,validateHistory};

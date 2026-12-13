import test from 'node:test';
import assert from 'node:assert/strict';
import {conversationContent} from '../src/conversation-content';
import {currentTattooIntake} from '../src/tattoo-inquiry-policy';
const client={role:'user',senderType:'CLIENT',content:'',metadata:{attachments:[{type:'image',url:'https://private.example/image'}]}};
test('text context retains the fact that a client supplied reference images without exposing media URLs or inventing visual details',()=>{
 const text=conversationContent(client);assert.match(text,/client supplied 1 reference image/);assert.match(text,/not been visually analyzed/);assert.doesNotMatch(text,/https:|tiger|realistic/);
 const history=[client,{...client,content:'About 4–5 inches',metadata:null}].map(conversationContent);
 assert.match(history.join('\n'),/reference image/);assert.match(history.join('\n'),/4–5 inches/);
});
test('attachment evidence is limited to client image metadata in the current intake',()=>{
 for(const message of [{...client,metadata:null},{...client,metadata:{attachments:[{type:'file'}]}},{...client,senderType:'ARTIST',role:'assistant'}])assert.doesNotMatch(conversationContent(message),/Attachment note/);
 const history=[{...client,id:'old'},{...client,id:'new',content:'A different tattoo',metadata:null}];
 assert.doesNotMatch(currentTattooIntake(history,'new').map(conversationContent).join('\n'),/Attachment note/);
 assert.equal(conversationContent({...client,metadata:{attachments:'bad'}}), '');
});

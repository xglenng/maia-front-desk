type HistoryMessage={role:string;senderType:string;content:string;metadata:unknown};
// Attachment facts come from stored provider metadata, never inferred from message text.
export function conversationContent(message:HistoryMessage){
 const metadata=message.metadata as {attachments?:Array<{type?:string}>}|null;
 const images=message.role==='user'&&message.senderType==='CLIENT'&&Array.isArray(metadata?.attachments)?metadata.attachments.filter(item=>item?.type==='image').length:0;
 const text=['OWNER','ARTIST'].includes(message.senderType)?`[Human artist reply] ${message.content}`:message.content;
 return images?`${text}\n[Attachment note: the client supplied ${images} reference image${images===1?'':'s'} with this message. The image content has not been visually analyzed.]`:text;
}

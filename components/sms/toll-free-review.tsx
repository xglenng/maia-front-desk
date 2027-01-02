export default function TollFreeReview({number}: {number: string}) {
 const displayNumber = number.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');
 return <section className="sms-review" aria-label="Toll-free verification" role="status">
  <div className="studio-texting-number">
   <strong>{displayNumber}</strong>
   <span>In review</span>
  </div>
  <p>No action needed. Your toll-free number is under review.</p>
 </section>;
}

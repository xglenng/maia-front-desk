// Navigation context is never used to authorize a provider connection.
export function squarePaymentSetupPath(artistId:string,fromSetup:boolean){
 const query=new URLSearchParams({artistId});
 if(fromSetup){query.set('onboardingStep','payments');query.set('onboardingItem','payments');}
 return '/settings/payments?'+query;
}
